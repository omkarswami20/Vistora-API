const crypto = require('crypto');
const AppError = require('../../utils/appError');
const { assertAllowedContent } = require('../../utils/contentPolicy');

const notFound = (what) => new AppError(`${what} not found`, 404);
const asMessage = ({ sender_id: senderId, ...message }, userId) => ({
  ...message,
  mine: senderId === userId,
});

function createTripService({ tripRepository, bookingService }) {
  async function ownProperty(hostId, propertyId) {
    if (!(await tripRepository.findOwnProperty(propertyId, hostId))) throw notFound('Property');
  }

  return {
    async getTrip(userId, bookingId) {
      const booking = await bookingService.getForParty(userId, bookingId);
      // The exact address and Wi-Fi are for confirmed guests only.
      const guide =
        booking.status === 'CONFIRMED' ? await tripRepository.findGuide(booking.property_id) : null;
      return { booking, guide, payment: await tripRepository.findPayment(bookingId) };
    },

    // Pretend payment: the amount comes from the booking, never from the client.
    async pay(userId, bookingId) {
      const booking = await bookingService.getForParty(userId, bookingId);
      if (booking.side !== 'GUEST') throw new AppError('Only the guest can pay', 403);
      if (booking.status !== 'CONFIRMED') {
        throw new AppError('You can pay once the stay is confirmed', 409);
      }
      const reference = `TEST-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const payment = await tripRepository.addPayment(bookingId, booking.total_price, reference);
      if (!payment) throw new AppError('This stay is already paid', 409);
      return payment;
    },

    async getGuide(hostId, propertyId) {
      await ownProperty(hostId, propertyId);
      return tripRepository.findGuide(propertyId);
    },

    async saveGuide(hostId, propertyId, guide) {
      await ownProperty(hostId, propertyId);
      assertAllowedContent(guide.address, guide.house_rules);
      return tripRepository.saveGuide(propertyId, guide);
    },

    async listMessages(userId, bookingId) {
      await bookingService.getForParty(userId, bookingId);
      const messages = await tripRepository.listMessages(bookingId);
      return messages.map((message) => asMessage(message, userId));
    },

    // Chat opens with confirmation, so it cannot be used to swap phone numbers before that.
    async sendMessage(user, bookingId, body) {
      const booking = await bookingService.getForParty(user.id, bookingId);
      if (booking.status !== 'CONFIRMED') {
        throw new AppError('Chat opens once the stay is confirmed', 409);
      }
      assertAllowedContent(body);
      const message = await tripRepository.addMessage(bookingId, user.id, body);
      const name = booking.side === 'HOST' ? booking.host_name : booking.guest_name;
      return asMessage({ ...message, sender_name: name }, user.id);
    },
  };
}

module.exports = createTripService;
