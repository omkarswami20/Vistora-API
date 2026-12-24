const createPropertyRepository = require('./property.repository');
const createPropertyService = require('./property.service');
const createPropertyController = require('./property.controller');
const createDescriptionService = require('./description.service');
const { createLlmClient } = require('./llm.client');
const propertyRoutes = require('./property.routes');

// repository (SQL) -> service (rules) -> controller (HTTP) -> routes (URLs + schemas)
async function propertiesModule(fastify) {
  const propertyService = createPropertyService({
    propertyRepository: createPropertyRepository(fastify.pg),
  });

  const descriptionService = createDescriptionService({
    llmClient: createLlmClient({ config: fastify.config, logger: fastify.log }),
  });

  await fastify.register(propertyRoutes, {
    controller: createPropertyController(propertyService, descriptionService),
  });
}

module.exports = propertiesModule;
