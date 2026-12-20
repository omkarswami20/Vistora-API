const AppError = require('../../../utils/appError');

// Fixed per-role OTPs for local development and automated tests ONLY.
// There is no SMS provider yet, so these stand in for "the code the user received".
// Never enabled in production unless ALLOW_FIXED_OTP=true is set on purpose (see config/env.js).
const OTP_BY_ROLE = {
  GUEST: '999999',
  HOST: '118899',
  ADMIN: '55555',
};

function createFixedOtpProvider({ logger }) {
  return {
    name: 'fixed',

    // "Sending" = logging, so a developer can see the code in the terminal.
    async send(user) {
      logger.info({ mobile: user.mobile, role: user.role, otp: OTP_BY_ROLE[user.role] }, 'DEV OTP');
    },

    async verify(user, otp) {
      return otp === OTP_BY_ROLE[user.role];
    },
  };
}

// Used when no real provider is configured and fixed OTPs are not allowed (i.e. production).
// Fails closed: login by OTP is unavailable rather than guessable.
function createUnconfiguredOtpProvider() {
  const unavailable = () => {
    throw new AppError('OTP login is not available: no OTP provider is configured', 503);
  };

  return { name: 'unconfigured', send: unavailable, verify: unavailable };
}

module.exports = { createFixedOtpProvider, createUnconfiguredOtpProvider };
