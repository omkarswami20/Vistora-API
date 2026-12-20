const createAuthRepository = require('./auth.repository');
const createAuthService = require('./auth.service');
const createAuthController = require('./auth.controller');
const authRoutes = require('./auth.routes');
const createOtpProvider = require('./otp');

// Composition root of the auth module: build the layers from the inside out and wire them
// together. Everything the module needs comes from the Fastify instance (dependency injection):
//   fastify.pg (database) -> repository -> service -> controller -> routes
async function authModule(fastify) {
  const authRepository = createAuthRepository(fastify.pg);

  const authService = createAuthService({
    authRepository,
    tokens: fastify.tokens,
    otpProvider: createOtpProvider({ config: fastify.config, logger: fastify.log }),
  });

  // Housekeeping: delete expired refresh tokens hourly (skipped in tests).
  if (fastify.config.NODE_ENV !== 'test') {
    const timer = setInterval(() => {
      authRepository.deleteExpiredRefreshTokens().catch((err) => fastify.log.error(err));
    }, 60 * 60 * 1000);
    timer.unref();
    fastify.addHook('onClose', async () => clearInterval(timer));
  }

  await fastify.register(authRoutes, { controller: createAuthController(authService) });
}

module.exports = authModule;
