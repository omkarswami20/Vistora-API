const { createFixedOtpProvider, createUnconfiguredOtpProvider } = require('./fixed.provider');

// Picks the OTP provider for this environment. This is the single seam for a real SMS/WhatsApp
// provider: implement { send(user), verify(user, otp) } and return it here when it is configured.
// A provider must generate random, expiring, single-use codes and store them hashed.
function createOtpProvider({ config, logger }) {
  if (config.fixedOtpEnabled) {
    if (config.isProduction) {
      logger.warn('ALLOW_FIXED_OTP is on in production: anyone can log in with the fixed OTPs');
    }
    return createFixedOtpProvider({ logger });
  }
  return createUnconfiguredOtpProvider();
}

module.exports = createOtpProvider;
