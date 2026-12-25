// Controller = the thin HTTP adapter: read from the request, call the service, shape the reply.
// No business logic here. Handlers are async and just `throw`; the global error handler
// (plugins/error-handler.js) formats errors, so there is no try/catch and no next().
function createAuthController(authService) {
  // Refresh / logout accept the token from the body or from a cookie.
  const readRefreshToken = (request) =>
    request.body?.refreshToken ?? request.cookies?.refreshToken ?? null;

  return {
    async register(request, reply) {
      const user = await authService.registerUser(request.body);
      return reply.code(201).send({ message: 'User registered successfully', user });
    },

    async requestOtp(request) {
      const result = await authService.requestOtp(request.body);
      return { message: 'OTP sent successfully', ...result };
    },

    async verifyOtp(request) {
      const result = await authService.verifyOtp(request.body);
      return { message: 'OTP verified successfully', ...result };
    },

    async setMpin(request) {
      const result = await authService.setMpin(request.body);
      return { message: 'MPIN set successfully', ...result };
    },

    async verifyMpin(request) {
      const result = await authService.verifyMpin(request.body);
      return { message: 'Login successful', ...result };
    },

    async refreshToken(request) {
      const result = await authService.refreshAccessToken({
        refreshToken: readRefreshToken(request),
      });
      return { message: 'Token refreshed successfully', ...result };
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

    async logout(request) {
      const result = await authService.logout({
        refreshToken: readRefreshToken(request),
        userId: request.user?.id ?? null,
      });
      return { message: 'Logged out successfully', ...result };
    },

    async logoutAll(request) {
      const result = await authService.logoutAll(request.user.id);
      return { message: 'Logged out from all sessions', ...result };
    },
  };
}

module.exports = createAuthController;
