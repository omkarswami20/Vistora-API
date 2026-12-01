const adminController = require('./admin.controller');
const { suspendUserSchema } = require('./admin.validation');
const validate = require('../../plugins/validate');
const { docBody } = require('../../utils/zodDocs');

async function validateUserIdParam(request, reply) {
  const rawId = request.params?.id;
  const numericId = Number(rawId);

  if (!rawId || Number.isNaN(numericId) || numericId <= 0 || !Number.isInteger(numericId)) {
    return reply.code(400).send({
      message: 'Invalid user ID. It must be a positive integer',
    });
  }
}

async function adminRoutes(fastify) {
  fastify.patch('/users/:id/suspend', {
    schema: {
      tags: ['Admin'],
      summary: 'Suspend or unsuspend a user (ADMIN only)',
      description: 'Suspending a user also revokes all of their refresh tokens.',
      params: {
        type: 'object',
        properties: { id: { type: 'integer', minimum: 1, description: 'Target user ID' } },
        required: ['id'],
      },
      body: docBody(suspendUserSchema),
      security: [{ bearerAuth: [] }],
    },
    preHandler: [
      fastify.authenticate,
      fastify.requireRole(['ADMIN']),
      validateUserIdParam,
      validate(suspendUserSchema),
    ],
    handler: adminController.suspendUser,
  });
}

module.exports = adminRoutes;
