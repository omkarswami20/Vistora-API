const createPropertyRepository = require('./property.repository');
const createPropertyService = require('./property.service');
const createPropertyController = require('./property.controller');
const propertyRoutes = require('./property.routes');

// repository (SQL) -> service (rules) -> controller (HTTP) -> routes (URLs + schemas)
async function propertiesModule(fastify) {
  const propertyService = createPropertyService({
    propertyRepository: createPropertyRepository(fastify.pg),
  });

  await fastify.register(propertyRoutes, {
    controller: createPropertyController(propertyService),
  });
}

module.exports = propertiesModule;
