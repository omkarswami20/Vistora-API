const {
  userIdParams,
  suspendUserBody,
  visibilityBody,
  userQuery,
  propertyQuery,
  responses,
} = require('./admin.schemas');
const { errorResponses } = require('../../validators/common.validation');

async function adminRoutes(fastify, { controller }) {
  // Every route in this module is ADMIN only. Order: authenticate, role, then validation.
  fastify.addHook('onRequest', fastify.authenticate);
  fastify.addHook('onRequest', fastify.requireRole(['ADMIN']));

  const docs = (summary, description, extra) => ({
    tags: ['Admin'],
    summary,
    description: `${description}\n\n**Errors:** 400 invalid input, 401, 403 not ADMIN, 404 missing.`,
    security: [{ bearerAuth: [] }],
    ...extra,
  });
  const ok = (schema) => ({ 200: schema, ...errorResponses });

  fastify.get('/stats', {
    schema: docs('Overview numbers', 'Users, listings and bookings.', {
      response: ok(responses.stats),
    }),
    handler: controller.stats,
  });

  fastify.get('/users', {
    schema: docs('List users', 'Search by name, email or mobile; filter by role. Newest 100.', {
      querystring: userQuery,
      response: ok(responses.users),
    }),
    handler: controller.users,
  });

  fastify.patch('/users/:id/suspend', {
    schema: docs(
      'Suspend or unsuspend a user',
      'Suspending also revokes all of their sessions and hides their listings.',
      { params: userIdParams, body: suspendUserBody, response: ok(responses.suspended) },
    ),
    handler: controller.suspendUser,
  });

  fastify.post('/users/:id/reset-mpin', {
    schema: docs('Reset a forgotten MPIN', 'The user sets a new MPIN at the next OTP login.', {
      params: userIdParams,
      response: ok(responses.message),
    }),
    handler: controller.resetMpin,
  });

  fastify.get('/properties', {
    schema: docs('List every listing', 'Including paused and hidden ones. Newest 100.', {
      querystring: propertyQuery,
      response: ok(responses.properties),
    }),
    handler: controller.properties,
  });

  fastify.patch('/properties/:id/visibility', {
    schema: docs('Hide or restore a listing', 'A hidden listing cannot be seen or booked.', {
      params: userIdParams,
      body: visibilityBody,
      response: ok(responses.message),
    }),
    handler: controller.setVisibility,
  });

  fastify.get('/audit', {
    schema: docs('Audit log', 'The latest 100 admin actions.', { response: ok(responses.audit) }),
    handler: controller.audit,
  });
}

module.exports = adminRoutes;
