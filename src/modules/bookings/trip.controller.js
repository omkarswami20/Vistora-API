function createTripController(tripService) {
  return {
    getTrip(request) {
      return tripService.getTrip(request.user.id, request.params.id);
    },
    async pay(request, reply) {
      const payment = await tripService.pay(request.user.id, request.params.id);
      return reply.code(201).send({ payment });
    },
    async addReview(request, reply) {
      const review = await tripService.addReview(request.user.id, request.params.id, request.body);
      return reply.code(201).send({ review });
    },
    async replyToReview(request) {
      const { id } = request.params;
      return { review: await tripService.replyToReview(request.user.id, id, request.body.reply) };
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
