const bcrypt = require('bcrypt');
const AppError = require('../../utils/appError');

const MPIN_SALT_ROUNDS = 10;

// Service = business rules. It knows nothing about HTTP (no request / reply) and nothing about
// SQL; it only talks to the repository and the token helper it is given (dependency injection).
function createAuthService({ authRepository, tokens, otpProvider, lockout }) {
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
      new Date(Date.now() + tokens.REFRESH_TTL_MS),
    );

    return { accessToken, refreshToken };
  }

  const isLocked = (user) => Boolean(user.locked_until) && new Date(user.locked_until) > new Date();

  const lockedError = (lockedUntil) => {
    const minutes = Math.max(1, Math.ceil((new Date(lockedUntil) - Date.now()) / 60000));
    return new AppError(
      `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}`,
      429,
    );
  };

  // Shared guard for every step of the login flow.
  async function getActiveUserByMobile(mobile) {
    const user = await authRepository.findUserByMobile(mobile);

    if (!user) {
      throw new AppError('No user found with this mobile number', 404);
    }
    if (user.is_suspended) {
      throw new AppError('This account has been suspended', 403);
    }
    if (isLocked(user)) {
      throw lockedError(user.locked_until);
    }
    return user;
  }

  // Counts a wrong OTP / MPIN against the ACCOUNT (the IP rate limit alone can be bypassed by
  // rotating IPs). The attempt that reaches the limit locks the account and says so.
  async function rejectAttempt(user, message, statusCode) {
    const result = await authRepository.registerFailedAttempt(
      user.id,
      lockout.maxAttempts,
      new Date(Date.now() + lockout.lockMinutes * 60 * 1000),
    );

    if (result && isLocked(result)) {
      throw lockedError(result.locked_until);
    }
    throw new AppError(message, statusCode);
  }

  // An OTP ticket buys exactly one login/MPIN change. The jti is recorded atomically, so two
  // parallel requests with the same ticket cannot both succeed.
  async function consumeOtpTicket(payload) {
    const consumed = await authRepository.consumeOtpTicket(
      payload.jti,
      new Date(payload.exp * 1000),
    );
    if (!consumed) {
      throw new AppError('OTP ticket has already been used. Please verify OTP again', 401);
    }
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

    return payload;
  }

  return {
    async registerUser({ name, email, mobile }) {
      if (await authRepository.findUserByMobile(mobile)) {
        throw new AppError('Mobile number is already registered', 409);
      }
      if (await authRepository.findUserByEmail(email)) {
        throw new AppError('Email is already registered', 409);
      }

      return authRepository.createUser({ name, email, mobile, role: 'MEMBER' });
    },

    async requestOtp({ mobile }) {
      const user = await getActiveUserByMobile(mobile);

      await otpProvider.send(user);

      return { otpSent: true, role: user.role };
    },

    async verifyOtp({ mobile, otp }) {
      const user = await getActiveUserByMobile(mobile);

      if (!(await otpProvider.verify(user, otp))) {
        return rejectAttempt(user, 'Invalid OTP', 400);
      }

      if (!user.is_verified) {
        await authRepository.markUserAsVerified(user.id);
        user.is_verified = true;
      }

      // Admin logs in with OTP only (no MPIN step).
      if (user.role === 'ADMIN') {
        await authRepository.resetFailedAttempts(user.id);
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
      const ticket = assertValidOtpTicket(otpTicket, user);
      await consumeOtpTicket(ticket);
      // Otherwise passing the OTP would be enough to replace the MPIN and take over the account.
      // A forgotten MPIN is reset by an admin.
      if (user.mpin_hash) {
        throw new AppError('MPIN is already set. Log in with it', 409);
      }

      const mpinHash = await bcrypt.hash(mpin, MPIN_SALT_ROUNDS);
      const updatedUser = await authRepository.updateUserMpinHash(user.id, mpinHash);
      await authRepository.resetFailedAttempts(user.id);

      return { user: sanitizeUser(updatedUser), ...(await issueSession(user)) };
    },

    async verifyMpin({ mobile, otpTicket, mpin }) {
      const user = await getActiveUserByMobile(mobile);
      const ticket = assertValidOtpTicket(otpTicket, user);

      if (!user.mpin_hash) {
        throw new AppError('MPIN is not set. Please set MPIN first', 400);
      }
      if (!(await bcrypt.compare(mpin, user.mpin_hash))) {
        return rejectAttempt(user, 'Invalid MPIN', 400);
      }

      // Only a correct MPIN uses up the ticket, so a typo does not force a new OTP.
      await consumeOtpTicket(ticket);
      await authRepository.resetFailedAttempts(user.id);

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
      if (isLocked(user)) {
        throw lockedError(user.locked_until);
      }
      if (user.role === 'ADMIN') {
        return { unlocked: true };
      }
      if (!user.mpin_hash) {
        throw new AppError('MPIN is not set for this user', 400);
      }
      if (!(await bcrypt.compare(mpin, user.mpin_hash))) {
        return rejectAttempt(user, 'Invalid MPIN', 400);
      }

      await authRepository.resetFailedAttempts(user.id);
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
