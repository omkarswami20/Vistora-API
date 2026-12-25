function createBookingController(bookingService) {
  return {
    async create(request, reply) {
      const booking = await bookingService.requestBooking(request.user.id, request.body);
      return reply.code(201).send({ booking });
    },

    async list(request) {
      return { bookings: await bookingService.listBookings(request.user.id, request.query.as) };
    },

    async act(request) {
      const { id } = request.params;
      return { booking: await bookingService.act(request.user, id, request.body.action) };
    },
  };
}

module.exports = createBookingController;
