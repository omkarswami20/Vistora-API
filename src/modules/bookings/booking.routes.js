const {
  createBookingBody,
  bookingIdParams,
  listQuery,
  actionBody,
  responses,
} = require('./booking.schemas');
const { errorResponses } = require('../../validators/common.validation');

const secured = [{ bearerAuth: [] }];

async function bookingRoutes(fastify, { controller }) {
  // A new array per route: the rate-limit plugin adds to it in place.
  const only = (...roles) => [fastify.authenticate, fastify.requireRole(roles)];

  fastify.post('/', {
    onRequest: only('MEMBER'),
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      tags: ['Bookings'],
      summary: 'Ask to book a stay',
      description:
        'Creates a PENDING request. The total is computed by the server.\n\n' +
        '**Errors:** 400 bad dates or too many people, 401, 403, 404 not bookable, 409 dates taken ' +
        'or already requested.',
      security: secured,
      body: createBookingBody,
      response: { 201: responses.one, ...errorResponses },
    },
    handler: controller.create,
  });

  fastify.get('/', {
    onRequest: only('MEMBER'),
    schema: {
      tags: ['Bookings'],
      summary: 'Tourist trips (as=guest) or bookings of my properties (as=host)',
      description: 'Phone numbers are filled in only for CONFIRMED stays.\n\n**Errors:** 401, 403.',
      security: secured,
      querystring: listQuery,
      response: { 200: responses.many, ...errorResponses },
    },
    handler: controller.list,
  });

  fastify.patch('/:id', {
    onRequest: only('MEMBER'),
    schema: {
      tags: ['Bookings'],
      summary: 'Confirm, reject or cancel a booking',
      description:
        'Property owners confirm or reject PENDING requests; either side can cancel before check-in.\n\n' +
        '**Errors:** 401, 403, 404 not yours, 409 wrong status or dates taken.',
      security: secured,
      params: bookingIdParams,
      body: actionBody,
      response: { 200: responses.one, ...errorResponses },
    },
    handler: controller.act,
  });
}

module.exports = bookingRoutes;
