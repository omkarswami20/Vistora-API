// Controller = the thin HTTP adapter: read from the request, call the service, shape the reply.
// No business logic here. Handlers are async and just `throw`; the global error handler
// (plugins/error-handler.js) formats errors, so there is no try/catch and no next().
function createAuthController(authService, sessionCookie, { demoOtp }) {
  // The refresh token leaves the server only as an HttpOnly cookie, never in a response body.
  const startSession = (reply, { refreshToken, ...body }) => {
    if (refreshToken) sessionCookie.set(reply, refreshToken);
    return body;
  };

  return {
    async loginOptions() {
      return demoOtp ? { demoMode: true, demoOtp } : { demoMode: false };
    },

    async register(request, reply) {
      const user = await authService.registerUser(request.body);
      return reply.code(201).send({ message: 'User registered successfully', user });
    },

    async requestOtp(request) {
      const result = await authService.requestOtp(request.body);
      return { message: 'OTP sent successfully', ...result };
    },

    async verifyOtp(request, reply) {
      const result = await authService.verifyOtp(request.body);
      return { message: 'OTP verified successfully', ...startSession(reply, result) };
    },

    async setMpin(request, reply) {
      const result = await authService.setMpin(request.body);
      return { message: 'MPIN set successfully', ...startSession(reply, result) };
    },

    async verifyMpin(request, reply) {
      const result = await authService.verifyMpin(request.body);
      return { message: 'Login successful', ...startSession(reply, result) };
    },

    async refreshToken(request, reply) {
      const result = await authService.refreshAccessToken({
        refreshToken: sessionCookie.read(request),
      });
      return { message: 'Token refreshed successfully', ...startSession(reply, result) };
    },

    async me(request) {
      return { user: { ...request.user, is_verified: true } };
    },

    async unlockMpin(request) {
      const result = await authService.unlockMpin({
        userId: request.user.id,
        mpin: request.body.mpin,
      });
      return { message: 'Unlocked successfully', ...result };
    },

    async logout(request, reply) {
      const result = await authService.logout({ refreshToken: sessionCookie.read(request) });
      sessionCookie.clear(reply);
      return { message: 'Logged out successfully', ...result };
    },

    async logoutAll(request, reply) {
      const result = await authService.logoutAll(request.user.id);
      sessionCookie.clear(reply);
      return { message: 'Logged out from all sessions', ...result };
    },
  };
}

module.exports = createAuthController;
