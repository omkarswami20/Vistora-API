const AppError = require('../../utils/appError');
const { countNights, nextStatus } = require('./booking.rules');

// Phone numbers are exchanged only once a stay is confirmed.
function withContactRules(booking) {
  if (booking.status === 'CONFIRMED') return booking;
  return { ...booking, guest_mobile: null, host_mobile: null };
}

// One account can be either side of a stay, so the side comes from the booking, not the account.
const sideOf = (booking, userId) => (booking.host_id === userId ? 'HOST' : 'GUEST');
const forViewer = (booking, userId) => ({
  ...withContactRules(booking),
  side: sideOf(booking, userId),
});

const datesTaken = () => new AppError('Those dates are already booked', 409);

function createBookingService({ bookingRepository }) {
  // 404 for anyone who is neither the guest nor the host, so ids reveal nothing.
  async function partyBooking(userId, bookingId) {
    const booking = await bookingRepository.findById(bookingId);
    if (!booking || ![booking.guest_id, booking.host_id].includes(userId)) {
      throw new AppError('Booking not found', 404);
    }
    return booking;
  }

  return {
    async getForParty(userId, bookingId) {
      return forViewer(await partyBooking(userId, bookingId), userId);
    },

    async requestBooking(guestId, { property_id: propertyId, check_in, check_out, guests }) {
      const nights = countNights(check_in, check_out);

      const property = await bookingRepository.findBookableProperty(propertyId);
      if (!property) throw new AppError('Property not found', 404);
      if (property.host_id === guestId) throw new AppError('You cannot book your own place', 400);
      if (guests > property.max_guests) {
        throw new AppError(`This place takes at most ${property.max_guests} people`, 400);
      }

      const clash = await bookingRepository.findClash(propertyId, guestId, check_in, check_out);
      if (clash?.status === 'CONFIRMED') throw datesTaken();
      if (clash) throw new AppError('You already asked for these dates', 409);

      // The price is computed here, never taken from the client.
      const total = (Math.round(Number(property.price_per_night) * 100) * nights) / 100;
      const { id } = await bookingRepository.create({
        propertyId,
        guestId,
        checkIn: check_in,
        checkOut: check_out,
        guests,
        total,
      });
      return forViewer(await bookingRepository.findById(id), guestId);
    },

    async listBookings(userId, as) {
      const bookings =
        as === 'host'
          ? await bookingRepository.listForHost(userId)
          : await bookingRepository.listForGuest(userId);
      return bookings.map((booking) => forViewer(booking, userId));
    },

    async act(user, bookingId, action) {
      const booking = await partyBooking(user.id, bookingId);

      const status = nextStatus(booking, action, sideOf(booking, user.id));
      try {
        if (!(await bookingRepository.updateStatus(bookingId, booking.status, status))) {
          throw new AppError('This booking has just changed. Please reload', 409);
        }
      } catch (error) {
        // 23P01 = the exclusion constraint: another stay was confirmed on these nights.
        if (error.code === '23P01') throw datesTaken();
        throw error;
      }
      return forViewer({ ...booking, status }, user.id);
    },
  };
}

module.exports = createBookingService;
