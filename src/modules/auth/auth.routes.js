const {
  registerBody,
  otpRequestBody,
  otpVerifyBody,
  mpinSetBody,
  mpinVerifyBody,
  mpinUnlockBody,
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
const cookieSession = [{ refreshCookie: [] }];

// Routes = the map of URL -> schema (validation, docs, response shape) -> hooks -> handler.
// The Zod schemas run in Fastify's own validation step; nothing validates inside the handlers.
async function authRoutes(fastify, { controller, requireTrustedOrigin }) {
  fastify.get('/login-options', {
    schema: {
      tags: ['Auth'],
      summary: 'What the login screen should show',
      description:
        '`demoMode` is true only when `DEMO_MODE=true` and fixed OTPs are on; then `demoOtp` is ' +
        'the code to type. Otherwise no code is revealed.',
      response: { 200: responses.loginOptions, ...errorResponses },
    },
    handler: controller.loginOptions,
  });

  fastify.post('/register', {
    schema: {
      tags: ['Auth'],
      summary: 'Register an account (books stays and lists properties)',
      description:
        'Creates an account. No OTP is sent and no tokens are returned: log in with `/otp/request` next.\n\n' +
        '**Errors:** 400 invalid body, 409 mobile or email already registered.',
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
      description:
        'Login step 1. Returns the account role so the client can show the right screen.\n\n' +
        '**Errors:** 403 suspended, 404 unknown mobile, 429 too many requests or account locked, ' +
        '503 no OTP provider configured.',
      body: otpRequestBody,
      response: { 200: responses.otpRequest, ...errorResponses },
    },
    handler: controller.requestOtp,
  });

  fastify.post('/otp/verify', {
    config: authRateLimit,
    onRequest: [requireTrustedOrigin],
    schema: {
      tags: ['Auth'],
      summary: 'Verify OTP. ADMIN gets a session; other users get a 2-minute otpTicket',
      description:
        'ADMIN receives `user` and `accessToken`, plus the refresh token as an HttpOnly cookie. ' +
        'Other users receive `status` (`SET_MPIN_REQUIRED` or `ENTER_MPIN`) and a single-use ' +
        '`otpTicket`.\n\n' +
        '**Errors:** 400 wrong OTP, 403 suspended or origin not allowed, 404 unknown mobile, ' +
        '429 rate limit or account locked, 503 no OTP provider configured.',
      body: otpVerifyBody,
      response: { 200: responses.otpVerify, ...errorResponses },
    },
    handler: controller.verifyOtp,
  });

  fastify.post('/mpin/set', {
    onRequest: [requireTrustedOrigin],
    schema: {
      tags: ['Auth'],
      summary: 'Set the 4-digit MPIN (needs otpTicket)',
      description:
        'Stores the MPIN and starts a session (`accessToken` in the body, refresh token as an ' +
        'HttpOnly cookie). Only for accounts that have none.\n\n' +
        '**Errors:** 401 ticket invalid, expired or already used, 403 suspended or origin not allowed, ' +
        '404 unknown mobile, ' +
        '409 MPIN already set, ' +
        '429 account locked.',
      body: mpinSetBody,
      response: { 200: responses.session, ...errorResponses },
    },
    handler: controller.setMpin,
  });

  fastify.post('/mpin/verify', {
    config: authRateLimit,
    onRequest: [requireTrustedOrigin],
    schema: {
      tags: ['Auth'],
      summary: 'Login with MPIN (needs otpTicket, rate limited: 5/min)',
      description:
        'Login step 2 for returning users. Returns `accessToken` and sets the refresh token as an ' +
        'HttpOnly cookie. A wrong MPIN does not use up the ticket.\n\n' +
        '**Errors:** 400 wrong or unset MPIN, 401 ticket invalid, expired or used, ' +
        '403 suspended or origin not allowed, 404 unknown mobile, 429 rate limit or account locked.',
      body: mpinVerifyBody,
      response: { 200: responses.session, ...errorResponses },
    },
    handler: controller.verifyMpin,
  });

  fastify.post('/refresh', {
    onRequest: [requireTrustedOrigin],
    schema: {
      tags: ['Auth'],
      summary: 'Rotate the refresh token and get a new access token',
      description:
        'Takes no body: the refresh token is read from the `vistora_refresh` cookie and replaced ' +
        'by a new one. Each refresh token works once; replaying an old one revokes every session of ' +
        'that user.\n\n' +
        '**Errors:** 400 no cookie, 401 invalid, expired or already used, ' +
        '403 suspended or origin not allowed.',
      security: cookieSession,
      response: { 200: responses.refresh, ...errorResponses },
    },
    handler: controller.refreshToken,
  });

  fastify.get('/me', {
    onRequest: [fastify.authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'The logged-in user',
      description: 'Used by the app to check the session.\n\n**Errors:** 401, 403 suspended.',
      security: secured,
      response: { 200: responses.me, ...errorResponses },
    },
    handler: controller.me,
  });

  fastify.post('/mpin/unlock', {
    onRequest: [fastify.authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Unlock the app screen with MPIN',
      description:
        'Checks the MPIN of the logged-in user. Issues no tokens. ADMIN has no MPIN and is always unlocked.\n\n' +
        '**Errors:** 400 wrong or unset MPIN, 401 missing or expired access token, 403 suspended, ' +
        '429 account locked.',
      security: secured,
      body: mpinUnlockBody,
      response: { 200: responses.unlock, ...errorResponses },
    },
    handler: controller.unlockMpin,
  });

  fastify.post('/logout', {
    onRequest: [requireTrustedOrigin],
    schema: {
      tags: ['Auth'],
      summary: 'End this session',
      description:
        'Revokes the refresh token in the `vistora_refresh` cookie and clears the cookie. Without ' +
        'one, nothing is revoked. An issued access token stays valid until it expires (15 minutes).' +
        '\n\n**Errors:** 403 origin not allowed.',
      security: cookieSession,
      response: { 200: responses.loggedOut, ...errorResponses },
    },
    handler: controller.logout,
  });

  fastify.post('/logout-all', {
    onRequest: [fastify.authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Revoke every refresh token of the current user',
      description:
        'Logs out every device once its access token expires, and clears this session cookie.\n\n' +
        '**Errors:** 401 missing or expired access token, 403 suspended.',
      security: secured,
      response: { 200: responses.loggedOut, ...errorResponses },
    },
    handler: controller.logoutAll,
  });
}

module.exports = authRoutes;
