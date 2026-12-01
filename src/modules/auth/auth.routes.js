const authController = require('./auth.controller');
const {
  registerSchema,
  otpRequestSchema,
  otpVerifySchema,
  mpinSetSchema,
  mpinVerifySchema,
  refreshTokenSchema,
  mpinUnlockSchema,
} = require('./auth.validation');
const validate = require('../../plugins/validate');
const { docBody } = require('../../utils/zodDocs');

// Same limit as before: 5 requests / minute / IP on the sensitive endpoints.
const authRateLimit = {
  rateLimit: {
    max: 5,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      message: 'Too many attempts. Please try again after 1 minute.',
    }),
  },
};

const secured = [{ bearerAuth: [] }];

// A route file is a Fastify plugin: an async function that receives the (encapsulated)
// fastify instance. `fastify.authenticate` comes from plugins/auth.js.
async function authRoutes(fastify) {
  fastify.post('/register', {
    schema: {
      tags: ['Auth'],
      summary: 'Register a new GUEST or HOST account',
      body: docBody(registerSchema),
    },
    preHandler: [validate(registerSchema)],
    handler: authController.register,
  });

  fastify.post('/otp/request', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Request a login OTP (rate limited: 5/min)',
      body: docBody(otpRequestSchema),
    },
    preHandler: [validate(otpRequestSchema)],
    handler: authController.requestOtp,
  });

  fastify.post('/otp/verify', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Verify OTP. ADMIN gets tokens; GUEST/HOST get a 2-minute otpTicket',
      body: docBody(otpVerifySchema),
    },
    preHandler: [validate(otpVerifySchema)],
    handler: authController.verifyOtp,
  });

  fastify.post('/mpin/set', {
    schema: {
      tags: ['Auth'],
      summary: 'Set the 4-digit MPIN for the first time (needs otpTicket)',
      body: docBody(mpinSetSchema),
    },
    preHandler: [validate(mpinSetSchema)],
    handler: authController.setMpin,
  });

  fastify.post('/mpin/verify', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Login with MPIN (needs otpTicket, rate limited: 5/min)',
      body: docBody(mpinVerifySchema),
    },
    preHandler: [validate(mpinVerifySchema)],
    handler: authController.verifyMpin,
  });

  fastify.post('/refresh', {
    schema: {
      tags: ['Auth'],
      summary: 'Rotate the refresh token and get a new access token',
      description: 'Send `refreshToken` in the body or as a `refreshToken` cookie.',
      body: docBody(refreshTokenSchema),
    },
    preHandler: [validate(refreshTokenSchema)],
    handler: authController.refreshToken,
  });

  fastify.post('/mpin/unlock', {
    schema: {
      tags: ['Auth'],
      summary: 'Unlock the app screen with MPIN',
      body: docBody(mpinUnlockSchema),
      security: secured,
    },
    preHandler: [fastify.authenticate, validate(mpinUnlockSchema)],
    handler: authController.unlockMpin,
  });

  fastify.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Revoke one refresh token',
      description: 'Send `refreshToken` in the body or as a `refreshToken` cookie.',
    },
    handler: authController.logout,
  });

  fastify.post('/logout-all', {
    schema: {
      tags: ['Auth'],
      summary: 'Revoke every refresh token of the current user',
      security: secured,
    },
    preHandler: [fastify.authenticate],
    handler: authController.logoutAll,
  });
}

module.exports = authRoutes;
