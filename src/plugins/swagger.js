const fp = require('fastify-plugin');
const swagger = require('@fastify/swagger');
const swaggerUi = require('@fastify/swagger-ui');

// Must be registered BEFORE the route plugins so it can collect their schemas.
async function swaggerPlugin(fastify) {
  // Route `schema` objects are documentation only: Zod does the real validation in a
  // preHandler, so Fastify's built-in (Ajv) validator is turned into a no-op.
  fastify.setValidatorCompiler(() => (data) => ({ value: data }));

  await fastify.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Vistora API',
        description:
          'Property rental & booking backend (Fastify + PostgreSQL).\n\n' +
          'Login flow: `/api/auth/otp/request` -> `/api/auth/otp/verify` -> ' +
          '`/api/auth/mpin/set` or `/api/auth/mpin/verify` -> use `accessToken` with the **Authorize** button.',
        version: '2.0.0',
      },
      servers: [{ url: `http://localhost:${process.env.PORT || 5000}` }],
      tags: [
        { name: 'Auth', description: 'Registration, OTP + MPIN login, token refresh, logout' },
        { name: 'Properties', description: 'Browse and manage property listings' },
        { name: 'Admin', description: 'Admin-only user management' },
        { name: 'Health', description: 'Liveness and database checks' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            description: '15-minute access token returned by the login endpoints',
          },
        },
      },
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', persistAuthorization: true },
  });
}

module.exports = fp(swaggerPlugin, { name: 'swagger' });
