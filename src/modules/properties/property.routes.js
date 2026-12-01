const propertyController = require('./property.controller');
const { createPropertySchema } = require('./property.validation');
const validate = require('../../plugins/validate');
const { docBody } = require('../../utils/zodDocs');

const secured = [{ bearerAuth: [] }];

async function propertyRoutes(fastify) {
  const hostOnly = [fastify.authenticate, fastify.requireRole(['HOST'])];

  // ---- public ----
  fastify.get('/', {
    schema: { tags: ['Properties'], summary: 'Browse all active properties (public)' },
    handler: propertyController.getAllProperties,
  });

  // ---- host only ----
  fastify.post('/', {
    schema: {
      tags: ['Properties'],
      summary: 'List a new property (HOST only)',
      body: docBody(createPropertySchema),
      security: secured,
    },
    preHandler: [...hostOnly, validate(createPropertySchema)],
    handler: propertyController.createProperty,
  });

  fastify.get('/my-properties', {
    schema: {
      tags: ['Properties'],
      summary: "View the logged-in host's own listings (HOST only)",
      security: secured,
    },
    preHandler: hostOnly,
    handler: propertyController.getMyProperties,
  });

  // Alias kept for backward compatibility (hidden from the docs to avoid duplicates)
  fastify.get('/host/my-properties', {
    schema: { hide: true },
    preHandler: hostOnly,
    handler: propertyController.getMyProperties,
  });

  // ---- parameterized ----
  fastify.get('/:id', {
    schema: {
      tags: ['Properties'],
      summary: 'Property details with images & amenities (public)',
      params: {
        type: 'object',
        properties: { id: { type: 'string', description: 'Property ID' } },
        required: ['id'],
      },
    },
    handler: propertyController.getPropertyById,
  });
}

module.exports = propertyRoutes;
