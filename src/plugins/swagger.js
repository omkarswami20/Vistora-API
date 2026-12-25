const fp = require('fastify-plugin');
const swagger = require('@fastify/swagger');
const swaggerUi = require('@fastify/swagger-ui');
const { jsonSchemaTransform } = require('fastify-type-provider-zod');

// Must be registered BEFORE the modules so it can collect their route schemas.
// The docs are generated from the same Zod schemas that validate requests and serialize
// responses, so documentation and behavior cannot drift apart.
async function swaggerPlugin(fastify) {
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
      servers: [{ url: fastify.config.PUBLIC_URL ?? `http://localhost:${fastify.config.PORT}` }],
      tags: [
        { name: 'Auth', description: 'Registration, OTP + MPIN login, token refresh, logout' },
        { name: 'Properties', description: 'Browse and manage property listings' },
        { name: 'Bookings', description: 'Request, confirm and cancel stays' },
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
          refreshCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: 'vistora_refresh',
            description: 'HttpOnly cookie set by the login endpoints; the browser sends it itself',
          },
        },
      },
    },
    // Converts Zod schemas (request + response) into OpenAPI JSON Schema.
    transform: jsonSchemaTransform,
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', persistAuthorization: true },
  });
}

module.exports = fp(swaggerPlugin, { name: 'swagger' });
