const createBookingRepository = require('./booking.repository');
const createBookingService = require('./booking.service');
const createBookingController = require('./booking.controller');
const bookingRoutes = require('./booking.routes');
const createTripRepository = require('./trip.repository');
const createTripService = require('./trip.service');
const createTripController = require('./trip.controller');
const tripRoutes = require('./trip.routes');

async function bookingsModule(fastify) {
  const bookingService = createBookingService({
    bookingRepository: createBookingRepository(fastify.pg),
  });

  const tripService = createTripService({
    tripRepository: createTripRepository(fastify.pg),
    bookingService,
  });

  await fastify.register(tripRoutes, { controller: createTripController(tripService) });
  await fastify.register(bookingRoutes, { controller: createBookingController(bookingService) });
}

module.exports = bookingsModule;
