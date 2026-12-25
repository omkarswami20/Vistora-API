const {
  createPropertyBody,
  updatePropertyBody,
  generateDescriptionBody,
  propertyIdParams,
  listQuery,
  responses,
} = require('./property.schemas');
const { errorResponses } = require('../../validators/common.validation');

const secured = [{ bearerAuth: [] }];

async function propertyRoutes(fastify, { controller }) {
  // Auth + role run in `onRequest`, i.e. before the body is parsed or validated.
  // A function, so every route gets its OWN array. The rate-limit plugin appends its hook to the
  // array in place: with a shared one, the AI limit would also apply to every other host route.
  const hostOnly = () => [fastify.authenticate, fastify.requireRole(['HOST'])];

  // ---- public ----
  fastify.get('/', {
    schema: {
      tags: ['Properties'],
      summary: 'Browse active properties (public, paginated)',
      description:
        'Newest first. `count` is the number of items in this page, not the total.\n\n' +
        '**Errors:** 400 `limit` outside 1-100 or negative `offset`.',
      querystring: listQuery,
      response: { 200: responses.list, ...errorResponses },
    },
    handler: controller.getAllProperties,
  });

  fastify.get('/amenities', {
    schema: {
      tags: ['Properties'],
      summary: 'List the available amenities (public)',
      description: 'Use the returned ids in `amenity_ids` when listing a property.',
      response: { 200: responses.amenities, ...errorResponses },
    },
    handler: controller.getAmenities,
  });

  // ---- host only ----
  // Limited per host, not per IP: every call spends LLM quota.
  fastify.post('/generate-description', {
    onRequest: hostOnly(),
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
      description:
        'Returns a draft for the host to review. Nothing is saved.\n\n' +
        '**Errors:** 400 invalid body, 401, 403 not a HOST, 429 more than 5 a minute, 502 AI error or ' +
        'unusable reply, 503 AI not configured or busy, 504 AI timeout.',
      security: secured,
      body: generateDescriptionBody,
      response: { 200: responses.generated, ...errorResponses },
    },
    handler: controller.generateDescription,
  });

  fastify.post('/', {
    onRequest: hostOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'List a new property (HOST only)',
      description:
        'Saves the property, images and amenities in one transaction. The host comes from the token.\n\n' +
        '**Errors:** 400 invalid body, 401, 403 not a HOST. An unknown amenity id returns 400.',
      security: secured,
      body: createPropertyBody,
      response: { 201: responses.created, ...errorResponses },
    },
    handler: controller.createProperty,
  });

  fastify.get('/my-properties', {
    onRequest: hostOnly(),
    schema: {
      tags: ['Properties'],
      summary: "View the logged-in host's own listings (HOST only)",
      description: 'Includes inactive listings.\n\n**Errors:** 401, 403 not a HOST.',
      security: secured,
      response: { 200: responses.mine, ...errorResponses },
    },
    handler: controller.getMyProperties,
  });

  // Alias kept for backward compatibility (hidden from the docs to avoid duplicates)
  fastify.get('/host/my-properties', {
    onRequest: hostOnly(),
    schema: { hide: true, response: { 200: responses.mine, ...errorResponses } },
    handler: controller.getMyProperties,
  });

  // ---- parameterized ----
  fastify.patch('/:id', {
    onRequest: hostOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'Edit your own listing (HOST only)',
      description:
        'Send only the fields to change. `images` and `amenity_ids` replace the whole list.\n\n' +
        '**Errors:** 400 invalid or empty body or unknown amenity, 401, 403 not a HOST, ' +
        '404 missing or not yours.',
      security: secured,
      params: propertyIdParams,
      body: updatePropertyBody,
      response: { 200: responses.updated, ...errorResponses },
    },
    handler: controller.updateProperty,
  });

  fastify.delete('/:id', {
    onRequest: hostOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'Delete your own listing (HOST only)',
      description:
        'Permanent. Images and amenity links are removed with it.\n\n' +
        '**Errors:** 400 invalid id, 401, 403 not a HOST, 404 missing or not yours.',
      security: secured,
      params: propertyIdParams,
      response: { 200: responses.deleted, ...errorResponses },
    },
    handler: controller.deleteProperty,
  });

  fastify.get('/:id', {
    schema: {
      tags: ['Properties'],
      summary: 'Property details with images & amenities (public)',
      description:
        'Shows the host name only, never contact details.\n\n' +
        '**Errors:** 400 invalid id, 404 missing or inactive.',
      params: propertyIdParams,
      response: { 200: responses.details, ...errorResponses },
    },
    handler: controller.getPropertyById,
  });
}

module.exports = propertyRoutes;
