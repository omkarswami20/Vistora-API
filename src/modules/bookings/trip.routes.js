const { guideBody, messageBody, reviewBody, replyBody, responses } = require('./trip.schemas');
const { bookingIdParams } = require('./booking.schemas');
const { errorResponses } = require('../../validators/common.validation');

// Registered next to the booking routes, under /api/bookings.
async function tripRoutes(fastify, { controller }) {
  const member = () => [fastify.authenticate, fastify.requireRole(['MEMBER'])];
  const docs = (summary, description, extra) => ({
    tags: ['Bookings'],
    summary,
    description,
    security: [{ bearerAuth: [] }],
    ...extra,
  });
  const ok = (schema, code = 200) => ({ [code]: schema, ...errorResponses });

  fastify.get('/:id', {
    onRequest: member(),
    schema: docs(
      'One trip, for its tourist or property owner',
      'The arrival guide is filled in only for CONFIRMED stays.\n\n**Errors:** 401, 403, 404.',
      { params: bookingIdParams, response: ok(responses.trip) },
    ),
    handler: controller.getTrip,
  });

  fastify.post('/:id/pay', {
    onRequest: member(),
    schema: docs(
      'Pay for a confirmed stay (pretend)',
      'No money moves and no card details are accepted. The amount is the booking total.\n\n' +
        '**Errors:** 401, 403 not the tourist, 404, 409 not confirmed or already paid.',
      { params: bookingIdParams, response: ok(responses.payment, 201) },
    ),
    handler: controller.pay,
  });

  fastify.post('/:id/review', {
    onRequest: member(),
    schema: docs(
      'Review a stay after check-out',
      '**Errors:** 400, 401, 403 not the tourist, 404, 409 too early or already reviewed.',
      { params: bookingIdParams, body: reviewBody, response: ok(responses.review, 201) },
    ),
    handler: controller.addReview,
  });

  fastify.post('/:id/review/reply', {
    onRequest: member(),
    schema: docs(
      'Reply to a review',
      'Once.\n\n**Errors:** 400, 401, 403 not the property owner, 404, 409 nothing to reply to.',
      { params: bookingIdParams, body: replyBody, response: ok(responses.review) },
    ),
    handler: controller.replyToReview,
  });

  // `:id` here is a property id.
  fastify.get('/guides/:id', {
    onRequest: member(),
    schema: docs(
      'Read the arrival guide of your listing',
      'The id is the property id.\n\n**Errors:** 401, 403, 404 not your listing.',
      { params: bookingIdParams, response: ok(responses.guide) },
    ),
    handler: controller.getGuide,
  });

  fastify.put('/guides/:id', {
    onRequest: member(),
    schema: docs(
      'Write the arrival guide of your listing',
      'The id is the property id.\n\n**Errors:** 400, 401, 403, 404 not your listing.',
      { params: bookingIdParams, body: guideBody, response: ok(responses.guide) },
    ),
    handler: controller.saveGuide,
  });

  fastify.get('/:id/messages', {
    onRequest: member(),
    schema: docs('Read the trip chat', 'Newest 200.\n\n**Errors:** 401, 403, 404.', {
      params: bookingIdParams,
      response: ok(responses.messages),
    }),
    handler: controller.listMessages,
  });

  fastify.post('/:id/messages', {
    onRequest: member(),
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: docs(
      'Send a chat message',
      'Only for CONFIRMED stays.\n\n**Errors:** 400, 401, 403, 404, 409 not confirmed, 429.',
      { params: bookingIdParams, body: messageBody, response: ok(responses.message, 201) },
    ),
    handler: controller.sendMessage,
  });
}

module.exports = tripRoutes;
