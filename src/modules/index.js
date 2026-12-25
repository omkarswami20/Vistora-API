// Single entry point for every feature module.
// To add a feature: create src/modules/<name>/ with an index.js, then register it here.
async function modules(fastify) {
  await fastify.register(require('./health'));
  await fastify.register(require('./auth'), { prefix: '/api/auth' });
  await fastify.register(require('./properties'), { prefix: '/api/properties' });
  await fastify.register(require('./bookings'), { prefix: '/api/bookings' });
  await fastify.register(require('./admin'), { prefix: '/api/admin' });
}

module.exports = modules;
