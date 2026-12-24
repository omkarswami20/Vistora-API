const fp = require('fastify-plugin');
const { hasZodFastifySchemaValidationErrors } = require('fastify-type-provider-zod');

// Turns Zod's "/address/street" style path into "address.street".
const toField = (instancePath) => instancePath.replace(/^\//, '').replace(/\//g, '.');

// One place for every error. Handlers just `throw` (or reject): no try/catch + next(error).
async function errorHandlerPlugin(fastify) {
  fastify.setErrorHandler((error, request, reply) => {
    // 1. Request failed Zod validation (body / params / querystring)
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send({
        message: 'Validation failed',
        errors: error.validation.map((issue) => ({
          field: toField(issue.instancePath),
          message: issue.message,
        })),
      });
    }

    // 2. Postgres unique-constraint violation (e.g. two parallel registrations)
    if (error.code === '23505') {
      return reply.code(409).send({ message: 'Resource already exists' });
    }

    const statusCode = error.statusCode ?? 500;

    // 3. Anything unexpected (bugs, DB down, response schema mismatch): log it, hide the details
    if (statusCode >= 500) {
      request.log.error(error);
      // `expose` marks messages we wrote ourselves, e.g. "the AI service is busy".
      const message = error.expose ? error.message : 'Internal server error';
      return reply.code(statusCode).send({ message });
    }

    // 4. Expected errors: AppError, rate limit (429), bad JSON (400), ...
    return reply.code(statusCode).send({ message: error.message });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      message: `Route ${request.method} ${request.url} not found`,
    });
  });
}

module.exports = fp(errorHandlerPlugin, { name: 'error-handler' });
