const fp = require('fastify-plugin');

// One place for every error. Handlers just `throw` (or reject) - no try/catch + next(error).
async function errorHandlerPlugin(fastify) {
  fastify.setErrorHandler((error, request, reply) => {
    const statusCode = error?.statusCode ?? 500;

    if (statusCode >= 500) {
      request.log.error(error);
      // Do not leak internals on server errors.
      return reply.code(statusCode).send({ message: 'Internal server error' });
    }

    return reply.code(statusCode).send({
      message: error?.message ?? 'Request failed',
    });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      message: `Route ${request.method} ${request.url} not found`,
    });
  });
}

module.exports = fp(errorHandlerPlugin, { name: 'error-handler' });
