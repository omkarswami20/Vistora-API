const {
  registerBody,
  otpRequestBody,
  otpVerifyBody,
  mpinSetBody,
  mpinVerifyBody,
  mpinUnlockBody,
  refreshTokenBody,
  responses,
} = require('./auth.schemas');
const { errorResponses } = require('../../validators/common.validation');

// 5 requests / minute / IP on the sensitive endpoints.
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

// Routes = the map of URL -> schema (validation, docs, response shape) -> hooks -> handler.
// The Zod schemas run in Fastify's own validation step; nothing validates inside the handlers.
async function authRoutes(fastify, { controller }) {
  fastify.post('/register', {
    schema: {
      tags: ['Auth'],
      summary: 'Register a new GUEST or HOST account',
      body: registerBody,
      response: { 201: responses.register, ...errorResponses },
    },
    handler: controller.register,
  });

  fastify.post('/otp/request', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Request a login OTP (rate limited: 5/min)',
      body: otpRequestBody,
      response: { 200: responses.otpRequest, ...errorResponses },
    },
    handler: controller.requestOtp,
  });

  fastify.post('/otp/verify', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Verify OTP. ADMIN gets tokens; GUEST/HOST get a 2-minute otpTicket',
      body: otpVerifyBody,
      response: { 200: responses.otpVerify, ...errorResponses },
    },
    handler: controller.verifyOtp,
  });

  fastify.post('/mpin/set', {
    schema: {
      tags: ['Auth'],
      summary: 'Set the 4-digit MPIN for the first time (needs otpTicket)',
      body: mpinSetBody,
      response: { 200: responses.session, ...errorResponses },
    },
    handler: controller.setMpin,
  });

  fastify.post('/mpin/verify', {
    config: authRateLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Login with MPIN (needs otpTicket, rate limited: 5/min)',
      body: mpinVerifyBody,
      response: { 200: responses.session, ...errorResponses },
    },
    handler: controller.verifyMpin,
  });

  fastify.post('/refresh', {
    schema: {
      tags: ['Auth'],
      summary: 'Rotate the refresh token and get a new access token',
      description:
        'Send `refreshToken` in the body or as a `refreshToken` cookie. Each refresh token works ' +
        'once; replaying an old one revokes every session of that user.',
      body: refreshTokenBody,
      response: { 200: responses.refresh, ...errorResponses },
    },
    handler: controller.refreshToken,
  });

  fastify.post('/mpin/unlock', {
    onRequest: [fastify.authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Unlock the app screen with MPIN',
      security: secured,
      body: mpinUnlockBody,
      response: { 200: responses.unlock, ...errorResponses },
    },
    handler: controller.unlockMpin,
  });

  fastify.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Revoke one refresh token',
      description: 'Send `refreshToken` in the body or as a `refreshToken` cookie.',
      body: refreshTokenBody,
      response: { 200: responses.loggedOut, ...errorResponses },
    },
    handler: controller.logout,
  });

  fastify.post('/logout-all', {
    onRequest: [fastify.authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Revoke every refresh token of the current user',
      security: secured,
      response: { 200: responses.loggedOut, ...errorResponses },
    },
    handler: controller.logoutAll,
  });
}

module.exports = authRoutes;
