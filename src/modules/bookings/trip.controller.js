function createTripController(tripService) {
  return {
    getTrip(request) {
      return tripService.getTrip(request.user.id, request.params.id);
    },
    async pay(request, reply) {
      const payment = await tripService.pay(request.user.id, request.params.id);
      return reply.code(201).send({ payment });
    },
    async getGuide(request) {
      return { guide: await tripService.getGuide(request.user.id, request.params.id) };
    },
    async saveGuide(request) {
      const guide = await tripService.saveGuide(request.user.id, request.params.id, request.body);
      return { guide };
    },
    async listMessages(request) {
      return { messages: await tripService.listMessages(request.user.id, request.params.id) };
    },
    async sendMessage(request, reply) {
      const message = await tripService.sendMessage(
        request.user,
        request.params.id,
        request.body.body,
      );
      return reply.code(201).send({ message });
    },
  };
}

module.exports = createTripController;
