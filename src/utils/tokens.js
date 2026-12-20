const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ACCESS_TTL = '15m';
const REFRESH_TTL_DAYS = 7;
const OTP_TICKET_TTL = '2m';

// One JWT_SECRET, three independent signing keys.
// key = HMAC(JWT_SECRET, purpose), so a token signed for one purpose can never verify as
// another (an otpTicket cannot be used as an access token), without extra env variables.
function deriveKey(secret, purpose) {
  return crypto.createHmac('sha256', secret).update(`vistora:${purpose}`).digest();
}

function createTokens(secret) {
  const keys = {
    access: deriveKey(secret, 'access'),
    refresh: deriveKey(secret, 'refresh'),
    otp: deriveKey(secret, 'otp-ticket'),
  };

  return {
    REFRESH_TTL_MS: REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,

    signAccess(user) {
      return jwt.sign(
        { userId: user.id, mobile: user.mobile, role: user.role },
        keys.access,
        { expiresIn: ACCESS_TTL }
      );
    },

    // jwtid makes every refresh token unique, even if two are issued in the same second.
    signRefresh(userId) {
      return jwt.sign({ userId, type: 'REFRESH' }, keys.refresh, {
        expiresIn: `${REFRESH_TTL_DAYS}d`,
        jwtid: crypto.randomUUID(),
      });
    },

    // jwtid identifies the ticket so the server can mark it used (single use).
    signOtpTicket(user) {
      return jwt.sign(
        { userId: user.id, mobile: user.mobile, role: user.role, purpose: 'OTP_VERIFIED' },
        keys.otp,
        { expiresIn: OTP_TICKET_TTL, jwtid: crypto.randomUUID() }
      );
    },

    // These throw jsonwebtoken errors (TokenExpiredError, JsonWebTokenError); callers map them.
    verifyAccess: (token) => jwt.verify(token, keys.access),
    verifyRefresh: (token) => jwt.verify(token, keys.refresh),
    verifyOtpTicket: (token) => jwt.verify(token, keys.otp),

    // Refresh tokens are stored hashed: a leaked database cannot be used to log in.
    hash: (token) => crypto.createHash('sha256').update(token).digest('hex'),
  };
}

module.exports = { createTokens };
