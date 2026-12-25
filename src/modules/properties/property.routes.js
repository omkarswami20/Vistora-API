const {
  createPropertyBody,
  updatePropertyBody,
  generateDescriptionBody,
  propertyIdParams,
  photoIdParams,
  listQuery,
  responses,
} = require('./property.schemas');
const { errorResponses } = require('../../validators/common.validation');

const secured = [{ bearerAuth: [] }];

async function propertyRoutes(fastify, { controller }) {
  // Auth + role run in `onRequest`, i.e. before the body is parsed or validated.
  // A function, so every route gets its OWN array. The rate-limit plugin appends its hook to the
  // array in place: with a shared one, the AI limit would also apply to every other host route.
  const memberOnly = () => [fastify.authenticate, fastify.requireRole(['MEMBER'])];

  // ---- public ----
  fastify.get('/', {
    schema: {
      tags: ['Properties'],
      summary: 'Search properties (public, paginated)',
      description:
        'Text, price, people and amenity filters. `count` is this page, `total` is all matches.\n\n' +
        '**Errors:** 400 invalid filter, `limit` outside 1-100 or negative `offset`.',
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

  // ---- photos ----
  // Raw image bytes as the request body. These parsers exist only inside this module.
  fastify.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp'],
    { parseAs: 'buffer', bodyLimit: 3 * 1024 * 1024 },
    (request, body, done) => done(null, body),
  );

  fastify.post('/photos', {
    onRequest: memberOnly(),
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: {
      tags: ['Properties'],
      summary: 'Upload a listing photo (logged-in users)',
      description:
        'Body: the image itself, with `Content-Type` image/jpeg, image/png or image/webp, 3 MB ' +
        'at most. Put the returned `url` in `images`.\n\n**Errors:** 400 not an image, 401, ' +
        '403 admin account, 413 too large.',
      security: secured,
      response: { 201: responses.uploaded, ...errorResponses },
    },
    handler: controller.uploadPhoto,
  });

  fastify.get('/photos/:id', {
    schema: {
      tags: ['Properties'],
      summary: 'Get an uploaded photo (public)',
      description: 'Returns the image bytes.',
      params: photoIdParams,
    },
    handler: controller.getPhoto,
  });

  // ---- host only ----
  // Limited per host, not per IP: every call spends LLM quota.
  fastify.post('/generate-description', {
    onRequest: memberOnly(),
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
      summary: 'Draft a listing description with AI (logged-in users, 5/min)',
      description:
        'Returns a draft for the property owner to review. Nothing is saved.\n\n' +
        '**Errors:** 400 invalid body, 401, 403 admin account, 429 more than 5 a minute, 502 AI error or ' +
        'unusable reply, 503 AI not configured or busy, 504 AI timeout.',
      security: secured,
      body: generateDescriptionBody,
      response: { 200: responses.generated, ...errorResponses },
    },
    handler: controller.generateDescription,
  });

  fastify.post('/', {
    onRequest: memberOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'List a new property (logged-in users)',
      description:
        'Saves the property, images and amenities in one transaction. The owner comes from the token.\n\n' +
        '**Errors:** 400 invalid body, 401, 403 admin account. An unknown amenity id returns 400.',
      security: secured,
      body: createPropertyBody,
      response: { 201: responses.created, ...errorResponses },
    },
    handler: controller.createProperty,
  });

  fastify.get('/my-properties', {
    onRequest: memberOnly(),
    schema: {
      tags: ['Properties'],
      summary: "View the logged-in owner's own listings (logged-in users)",
      description: 'Includes inactive listings.\n\n**Errors:** 401, 403 admin account.',
      security: secured,
      response: { 200: responses.mine, ...errorResponses },
    },
    handler: controller.getMyProperties,
  });

  // Alias kept for backward compatibility (hidden from the docs to avoid duplicates)
  fastify.get('/host/my-properties', {
    onRequest: memberOnly(),
    schema: { hide: true, response: { 200: responses.mine, ...errorResponses } },
    handler: controller.getMyProperties,
  });

  // ---- parameterized ----
  fastify.patch('/:id', {
    onRequest: memberOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'Edit your own listing (logged-in users)',
      description:
        'Send only the fields to change. `images` and `amenity_ids` replace the whole list.\n\n' +
        '**Errors:** 400 invalid or empty body or unknown amenity, 401, 403 admin account, ' +
        '404 missing or not yours.',
      security: secured,
      params: propertyIdParams,
      body: updatePropertyBody,
      response: { 200: responses.updated, ...errorResponses },
    },
    handler: controller.updateProperty,
  });

  fastify.delete('/:id', {
    onRequest: memberOnly(),
    schema: {
      tags: ['Properties'],
      summary: 'Delete your own listing (logged-in users)',
      description:
        'Removes the listing from the site. Its history is kept.\n\n' +
        '**Errors:** 400 invalid id, 401, 403 admin account, 404 missing or not yours.',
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
        'Shows the owner name only, never contact details.\n\n' +
        '**Errors:** 400 invalid id, 404 missing or inactive.',
      params: propertyIdParams,
      response: { 200: responses.details, ...errorResponses },
    },
    handler: controller.getPropertyById,
  });
}

module.exports = propertyRoutes;
