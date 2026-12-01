const authService = require('./auth.service');

// Fastify handlers are async (request, reply). No try/catch and no next():
// anything thrown here is caught by the global error handler.

async function register(request, reply) {
  const user = await authService.registerUser(request.body ?? {});

  return reply.code(201).send({
    message: 'User registered successfully',
    user: user ?? null,
  });
}

async function requestOtp(request) {
  const result = await authService.requestOtp(request.body ?? {});

  return {
    message: 'OTP sent successfully',
    ...(result ?? {}),
  };
}

async function verifyOtp(request) {
  const result = await authService.verifyOtp(request.body ?? {});

  return {
    message: 'OTP verified successfully',
    ...(result ?? {}),
  };
}

async function setMpin(request) {
  const result = await authService.setMpin(request.body ?? {});

  return {
    message: 'MPIN set successfully',
    ...(result ?? {}),
  };
}

async function verifyMpin(request) {
  const result = await authService.verifyMpin(request.body ?? {});

  return {
    message: 'Login successful',
    ...(result ?? {}),
  };
}

async function refreshToken(request) {
  const token = request.body?.refreshToken ?? request.cookies?.refreshToken ?? null;
  const result = await authService.refreshAccessToken({ refreshToken: token });

  return {
    message: 'Token refreshed successfully',
    ...(result ?? {}),
  };
}

async function unlockMpin(request) {
  const result = await authService.unlockMpin({
    userId: request.user?.id ?? null,
    mpin: request.body?.mpin ?? null,
  });

  return {
    message: 'Unlocked successfully',
    ...(result ?? {}),
  };
}

async function logout(request) {
  const token = request.body?.refreshToken ?? request.cookies?.refreshToken ?? null;
  const result = await authService.logout({
    refreshToken: token,
    userId: request.user?.id ?? null,
  });

  return {
    message: 'Logged out successfully',
    ...(result ?? {}),
  };
}

async function logoutAll(request) {
  const result = await authService.logoutAll(request.user?.id ?? null);

  return {
    message: 'Logged out from all sessions',
    ...(result ?? {}),
  };
}

module.exports = {
  register,
  requestOtp,
  verifyOtp,
  setMpin,
  verifyMpin,
  refreshToken,
  unlockMpin,
  logout,
  logoutAll,
};
