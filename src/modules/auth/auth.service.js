const bcrypt = require('bcrypt');
const AppError = require('../../utils/appError');
const { OTP_BY_ROLE } = require('../../utils/otp.constants');

const MPIN_SALT_ROUNDS = 10;

// Service = business rules. It knows nothing about HTTP (no request / reply) and nothing about
// SQL; it only talks to the repository and the token helper it is given (dependency injection).
function createAuthService({ authRepository, tokens, config, logger }) {
  const sanitizeUser = (user) => {
    const { mpin_hash, ...safe } = user;
    return safe;
  };

  // Create an access + refresh token pair and store the refresh token (hashed).
  async function issueSession(user) {
    const accessToken = tokens.signAccess(user);
    const refreshToken = tokens.signRefresh(user.id);

    await authRepository.createRefreshToken(
      user.id,
      tokens.hash(refreshToken),
      new Date(Date.now() + tokens.REFRESH_TTL_MS)
    );

    return { accessToken, refreshToken };
  }

  // Shared guard for every step of the login flow.
  async function getActiveUserByMobile(mobile) {
    const user = await authRepository.findUserByMobile(mobile);

    if (!user) {
      throw new AppError('No user found with this mobile number', 404);
    }
    if (user.is_suspended) {
      throw new AppError('This account has been suspended', 403);
    }
    return user;
  }

  function assertValidOtpTicket(otpTicket, user) {
    let payload;
    try {
      payload = tokens.verifyOtpTicket(otpTicket);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError('OTP ticket has expired. Please verify OTP again', 401);
      }
      throw new AppError('Invalid OTP ticket', 401);
    }

    if (
      payload.purpose !== 'OTP_VERIFIED' ||
      payload.mobile !== user.mobile ||
      Number(payload.userId) !== Number(user.id)
    ) {
      throw new AppError('Invalid OTP ticket', 401);
    }
  }

  return {
    async registerUser({ name, email, mobile, role }) {
      if (await authRepository.findUserByMobile(mobile)) {
        throw new AppError('Mobile number is already registered', 409);
      }
      if (await authRepository.findUserByEmail(email)) {
        throw new AppError('Email is already registered', 409);
      }

      return authRepository.createUser({ name, email, mobile, role });
    },

    async requestOtp({ mobile }) {
      const user = await getActiveUserByMobile(mobile);

      // Development only: there is no SMS provider yet, so the OTP is logged instead of sent.
      if (!config.isProduction) {
        logger.info({ mobile: user.mobile, role: user.role, otp: OTP_BY_ROLE[user.role] }, 'DEV OTP');
      }

      return { otpSent: true, role: user.role };
    },

    async verifyOtp({ mobile, otp }) {
      const user = await getActiveUserByMobile(mobile);

      if (otp !== OTP_BY_ROLE[user.role]) {
        throw new AppError('Invalid OTP', 400);
      }

      if (!user.is_verified) {
        await authRepository.markUserAsVerified(user.id);
        user.is_verified = true;
      }

      // Admin logs in with OTP only (no MPIN step).
      if (user.role === 'ADMIN') {
        return { role: 'ADMIN', user: sanitizeUser(user), ...(await issueSession(user)) };
      }

      // Guest / Host get a 2-minute ticket proving the OTP step is done.
      return {
        status: user.mpin_hash ? 'ENTER_MPIN' : 'SET_MPIN_REQUIRED',
        otpTicket: tokens.signOtpTicket(user),
      };
    },

    async setMpin({ mobile, otpTicket, mpin }) {
      const user = await getActiveUserByMobile(mobile);
      assertValidOtpTicket(otpTicket, user);

      const mpinHash = await bcrypt.hash(mpin, MPIN_SALT_ROUNDS);
      const updatedUser = await authRepository.updateUserMpinHash(user.id, mpinHash);

      return { user: sanitizeUser(updatedUser), ...(await issueSession(user)) };
    },

    async verifyMpin({ mobile, otpTicket, mpin }) {
      const user = await getActiveUserByMobile(mobile);
      assertValidOtpTicket(otpTicket, user);

      if (!user.mpin_hash) {
        throw new AppError('MPIN is not set. Please set MPIN first', 400);
      }
      if (!(await bcrypt.compare(mpin, user.mpin_hash))) {
        throw new AppError('Invalid MPIN', 400);
      }

      return { user: sanitizeUser(user), ...(await issueSession(user)) };
    },

    // Refresh-token rotation: every refresh token works exactly once.
    async refreshAccessToken({ refreshToken }) {
      if (!refreshToken) {
        throw new AppError('Refresh token is required', 400);
      }

      let payload;
      try {
        payload = tokens.verifyRefresh(refreshToken);
      } catch {
        throw new AppError('Invalid or expired refresh token', 401);
      }

      // Atomically use up the token. null = it was already used or revoked.
      const consumed = await authRepository.consumeRefreshToken(tokens.hash(refreshToken));

      if (!consumed) {
        // A correctly signed token that is no longer stored = replay of an old token, which can
        // mean it was stolen. Revoke every session of that user (reuse detection).
        await authRepository.deleteRefreshTokensByUserId(payload.userId);
        throw new AppError('Refresh token expired or revoked', 401);
      }

      const user = await authRepository.findUserById(consumed.user_id);

      if (!user) {
        throw new AppError('User no longer exists', 401);
      }
      if (user.is_suspended) {
        throw new AppError('This account has been suspended', 403);
      }

      return issueSession(user);
    },

    async unlockMpin({ userId, mpin }) {
      const user = await authRepository.findUserById(userId);

      if (!user) {
        throw new AppError('User not found', 404);
      }
      if (user.is_suspended) {
        throw new AppError('This account has been suspended', 403);
      }
      if (user.role === 'ADMIN') {
        return { unlocked: true };
      }
      if (!user.mpin_hash) {
        throw new AppError('MPIN is not set for this user', 400);
      }
      if (!(await bcrypt.compare(mpin, user.mpin_hash))) {
        throw new AppError('Invalid MPIN', 400);
      }

      return { unlocked: true };
    },

    async logout({ refreshToken, userId }) {
      if (refreshToken) {
        await authRepository.deleteRefreshToken(tokens.hash(refreshToken));
      } else if (userId) {
        await authRepository.deleteRefreshTokensByUserId(userId);
      }

      return { loggedOut: true };
    },

    async logoutAll(userId) {
      await authRepository.deleteRefreshTokensByUserId(userId);
      return { loggedOut: true };
    },
  };
}

module.exports = createAuthService;
