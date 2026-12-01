const Fastify = require('fastify');
const cors = require('@fastify/cors');
const cookie = require('@fastify/cookie');
const rateLimit = require('@fastify/rate-limit');

const dbPlugin = require('./plugins/db');
const errorHandlerPlugin = require('./plugins/error-handler');
const authPlugin = require('./plugins/auth');
const swaggerPlugin = require('./plugins/swagger');

// buildApp() is a factory: it returns a fresh Fastify instance and does NOT listen.
// server.js starts it; tests can call buildApp() and use app.inject() with no port.
async function buildApp() {
  const isProd = process.env.NODE_ENV === 'production';

  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      ...(isProd
        ? {}
        : {
            transport: {
              target: 'pino-pretty',
              options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
            },
          }),
    },
  });

  // ---- infrastructure plugins ----
  await app.register(errorHandlerPlugin);
  await app.register(cors, {
    // Same behavior as before: reflect any origin, allow credentials.
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  });
  await app.register(cookie);
  // global: false -> only routes that opt in (the OTP / MPIN ones) are limited.
  await app.register(rateLimit, { global: false });
  await app.register(dbPlugin);
  await app.register(authPlugin);
  await app.register(swaggerPlugin); // before routes, so it can read their schemas

  // ---- feature modules (each one is a plugin with its own URL prefix) ----
  await app.register(require('./modules/auth/auth.routes'), { prefix: '/api/auth' });
  await app.register(require('./modules/properties/property.routes'), { prefix: '/api/properties' });
  await app.register(require('./modules/admin/admin.routes'), { prefix: '/api/admin' });

  // ---- health ----
  app.get(
    '/health',
    { schema: { tags: ['Health'], summary: 'API liveness check' } },
    async () => ({ message: 'API is running' })
  );

  app.get(
    '/health/database',
    { schema: { tags: ['Health'], summary: 'Check the PostgreSQL connection' } },
    async () => {
      const { rows } = await app.pg.query('SELECT NOW() AS connected_at');
      return {
        message: 'Database connected',
        connectedAt: rows?.[0]?.connected_at ?? null,
      };
    }
  );

  // Debug helper kept from the Express version
  app.post(
    '/testBody',
    { schema: { tags: ['Health'], summary: 'Echo the JSON body (debug helper)' } },
    async (request) => ({ receivedData: request.body ?? null })
  );

  return app;
}

module.exports = buildApp;
