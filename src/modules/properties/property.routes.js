const {
  createPropertyBody,
  generateDescriptionBody,
  propertyIdParams,
  listQuery,
  responses,
} = require('./property.schemas');
const { errorResponses } = require('../../validators/common.validation');

const secured = [{ bearerAuth: [] }];

async function propertyRoutes(fastify, { controller }) {
  // Auth + role run in `onRequest`, i.e. before the body is parsed or validated.
  const hostOnly = [fastify.authenticate, fastify.requireRole(['HOST'])];

  // ---- public ----
  fastify.get('/', {
    schema: {
      tags: ['Properties'],
      summary: 'Browse active properties (public, paginated)',
      querystring: listQuery,
      response: { 200: responses.list, ...errorResponses },
    },
    handler: controller.getAllProperties,
  });

  fastify.get('/amenities', {
    schema: {
      tags: ['Properties'],
      summary: 'List the available amenities (public)',
      response: { 200: responses.amenities, ...errorResponses },
    },
    handler: controller.getAmenities,
  });

  // ---- host only ----
  // Limited per host, not per IP: every call spends LLM quota.
  fastify.post('/generate-description', {
    onRequest: hostOnly,
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute',
        keyGenerator: (request) => `describe:${request.user.id}`,
        errorResponseBuilder: () => ({
          statusCode: 429,
          message: 'Too many AI requests. Please try again after 1 minute.',
        }),
      },
    },
    schema: {
      tags: ['Properties'],
      summary: 'Draft a listing description with AI (HOST only, 5/min)',
      security: secured,
      body: generateDescriptionBody,
      response: { 200: responses.generated, ...errorResponses },
    },
    handler: controller.generateDescription,
  });

  fastify.post('/', {
    onRequest: hostOnly,
    schema: {
      tags: ['Properties'],
      summary: 'List a new property (HOST only)',
      security: secured,
      body: createPropertyBody,
      response: { 201: responses.created, ...errorResponses },
    },
    handler: controller.createProperty,
  });

  fastify.get('/my-properties', {
    onRequest: hostOnly,
    schema: {
      tags: ['Properties'],
      summary: "View the logged-in host's own listings (HOST only)",
      security: secured,
      response: { 200: responses.mine, ...errorResponses },
    },
    handler: controller.getMyProperties,
  });

  // Alias kept for backward compatibility (hidden from the docs to avoid duplicates)
  fastify.get('/host/my-properties', {
    onRequest: hostOnly,
    schema: { hide: true, response: { 200: responses.mine, ...errorResponses } },
    handler: controller.getMyProperties,
  });

  // ---- parameterized ----
  fastify.get('/:id', {
    schema: {
      tags: ['Properties'],
      summary: 'Property details with images & amenities (public)',
      params: propertyIdParams,
      response: { 200: responses.details, ...errorResponses },
    },
    handler: controller.getPropertyById,
  });
}

module.exports = propertyRoutes;
