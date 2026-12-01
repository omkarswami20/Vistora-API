const { userIdParams, suspendUserBody, suspendUserResponse } = require('./admin.schemas');
const { errorResponses } = require('../../validators/common.validation');

async function adminRoutes(fastify, { controller }) {
  fastify.patch('/users/:id/suspend', {
    // Order matters: authenticate -> role check -> (then Fastify validates params + body).
    onRequest: [fastify.authenticate, fastify.requireRole(['ADMIN'])],
    schema: {
      tags: ['Admin'],
      summary: 'Suspend or unsuspend a user (ADMIN only)',
      description: 'Suspending a user also revokes all of their refresh tokens.',
      security: [{ bearerAuth: [] }],
      params: userIdParams,
      body: suspendUserBody,
      response: { 200: suspendUserResponse, ...errorResponses },
    },
    handler: controller.suspendUser,
  });
}

module.exports = adminRoutes;
