const { z } = require('zod');
const { isoDate, errorResponses } = require('../../validators/common.validation');

const messageResponse = z.object({ message: z.string() });

// Liveness and readiness probes (used by load balancers / uptime monitors).
async function healthModule(fastify) {
  fastify.get('/health', {
    schema: {
      tags: ['Health'],
      summary: 'API liveness check',
      description: 'Answers without touching the database.',
      response: { 200: messageResponse },
    },
    handler: async () => ({ message: 'API is running' }),
  });

  fastify.get('/health/database', {
    schema: {
      tags: ['Health'],
      summary: 'Check the PostgreSQL connection',
      description: 'Runs `SELECT NOW()`. Returns 500 if the database is unreachable.',
      response: { 200: messageResponse.extend({ connectedAt: isoDate }), ...errorResponses },
    },
    handler: async () => {
      const { rows } = await fastify.pg.query('SELECT NOW() AS connected_at');
      return { message: 'Database connected', connectedAt: rows[0].connected_at };
    },
  });
}

module.exports = healthModule;
