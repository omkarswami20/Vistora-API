const createBookingRepository = require('./booking.repository');
const createBookingService = require('./booking.service');
const createBookingController = require('./booking.controller');
const bookingRoutes = require('./booking.routes');

async function bookingsModule(fastify) {
  const bookingService = createBookingService({
    bookingRepository: createBookingRepository(fastify.pg),
  });

  await fastify.register(bookingRoutes, { controller: createBookingController(bookingService) });
}

module.exports = bookingsModule;
