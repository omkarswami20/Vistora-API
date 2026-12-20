const Fastify = require('fastify');
const { validatorCompiler, serializerCompiler } = require('fastify-type-provider-zod');
const { loadConfig } = require('./config/env');

// buildApp() is a factory: it returns a fresh Fastify instance and does NOT listen.
//   - server.js calls it and then listen()s.
//   - tests call buildApp({ config, pg: fakePool }) and use app.inject(), no port, no database.
async function buildApp({ config = loadConfig(), pg } = {}) {
  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    logger: {
      level: config.LOG_LEVEL,
      // Human-readable logs only while developing; JSON logs in production, nothing special in tests.
      ...(config.NODE_ENV === 'development'
        ? {
            transport: {
              target: 'pino-pretty',
              options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname,reqId' },
            },
          }
        : {}),
    },
    // Replace the two verbose "incoming request" / "request completed" entries
    // with the single summary line logged in the onResponse hook below.
    logController: new Fastify.LogController({ disableRequestLogging: true }),
  });

  // Zod is the one schema language: it validates requests, serializes responses (dropping any
  // field that is not declared) and generates the Swagger docs.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Everything below can read the validated settings through `fastify.config`.
  app.decorate('config', config);

  // One line per request: "GET /api/properties 200 12ms". Swagger UI files are skipped.
  app.addHook('onResponse', (request, reply, done) => {
    if (!request.url.startsWith('/docs')) {
      const status = reply.statusCode;
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
      request.log[level](
        `${request.method} ${request.url.split('?')[0]} ${status} ${Math.round(reply.elapsedTime)}ms`,
      );
    }
    done();
  });

  // 1. infrastructure: error handler, CORS/helmet/cookies/rate limit, database, auth, swagger
  await app.register(require('./plugins'), { pg });
  // 2. features: health, auth, properties, admin
  await app.register(require('./modules'));

  return app;
}

module.exports = buildApp;
