const createAuthRepository = require('./auth.repository');
const createAuthService = require('./auth.service');
const createAuthController = require('./auth.controller');
const authRoutes = require('./auth.routes');
const createOtpProvider = require('./otp');
const { FIXED_OTP } = require('./otp/fixed.provider');
const { createSessionCookie } = require('./session-cookie');
const { createOriginGuard } = require('./origin-guard');

// Composition root of the auth module: build the layers from the inside out and wire them
// together. Everything the module needs comes from the Fastify instance (dependency injection):
//   fastify.pg (database) -> repository -> service -> controller -> routes
async function authModule(fastify) {
  const authRepository = createAuthRepository(fastify.pg);

  const authService = createAuthService({
    authRepository,
    tokens: fastify.tokens,
    otpProvider: createOtpProvider({ config: fastify.config, logger: fastify.log }),
    lockout: {
      maxAttempts: fastify.config.AUTH_MAX_FAILED_ATTEMPTS,
      lockMinutes: fastify.config.AUTH_LOCK_MINUTES,
    },
  });

  // Housekeeping: delete expired refresh tokens and used OTP tickets hourly (skipped in tests).
  if (fastify.config.NODE_ENV !== 'test') {
    const timer = setInterval(
      () => {
        authRepository.deleteExpiredRefreshTokens().catch((err) => fastify.log.error(err));
        authRepository.deleteExpiredOtpTickets().catch((err) => fastify.log.error(err));
      },
      60 * 60 * 1000,
    );
    timer.unref();
    fastify.addHook('onClose', async () => clearInterval(timer));
  }

  const sessionCookie = createSessionCookie({
    ...fastify.config.sessionCookie,
    maxAgeMs: fastify.tokens.REFRESH_TTL_MS,
  });

  await fastify.register(authRoutes, {
    controller: createAuthController(authService, sessionCookie, {
      // The code is public knowledge only when the operator declared this a demo.
      demoOtp: fastify.config.demoMode ? FIXED_OTP : null,
    }),
    requireTrustedOrigin: createOriginGuard(fastify.config.corsOrigins),
  });
}

module.exports = authModule;
