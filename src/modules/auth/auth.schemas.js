const { z } = require('zod');
const {
  mobileSchema,
  otpSchema,
  mpinSchema,
  userSchema,
} = require('../../validators/common.validation');

// ---------- request bodies ----------
const registerBody = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must contain at least 2 characters')
      .max(100, 'Name cannot exceed 100 characters'),
    email: z.string().trim().email('Please provide a valid email address').max(150),
    mobile: mobileSchema,
    role: z.enum(['GUEST', 'HOST']).default('GUEST'),
  })
  .strict();

const otpRequestBody = z.object({ mobile: mobileSchema }).strict();

const otpVerifyBody = z.object({ mobile: mobileSchema, otp: otpSchema }).strict();

const mpinSetBody = z
  .object({
    mobile: mobileSchema,
    otpTicket: z.string().trim().min(1, 'OTP ticket is required'),
    mpin: mpinSchema,
  })
  .strict();

const mpinVerifyBody = mpinSetBody;

const mpinUnlockBody = z.object({ mpin: mpinSchema }).strict();

// Refresh / logout accept the token in the body OR in a `refreshToken` cookie, so the body is optional.
const refreshTokenBody = z
  .object({
    refreshToken: z.string().trim().min(1, 'Refresh token is required').optional(),
  })
  .optional();

// ---------- responses ----------
const tokenPair = {
  accessToken: z.string(),
  refreshToken: z.string(),
};

const responses = {
  me: z.object({ user: userSchema }),
  register: z.object({ message: z.string(), user: userSchema }),
  otpRequest: z.object({ message: z.string(), otpSent: z.boolean(), role: z.string() }),
  // ADMIN gets tokens straight away; GUEST / HOST get a short-lived otpTicket + next step.
  otpVerify: z.object({
    message: z.string(),
    role: z.string().optional(),
    user: userSchema.optional(),
    ...Object.fromEntries(
      Object.entries(tokenPair).map(([key, schema]) => [key, schema.optional()]),
    ),
    status: z.enum(['ENTER_MPIN', 'SET_MPIN_REQUIRED']).optional(),
    otpTicket: z.string().optional(),
  }),
  session: z.object({ message: z.string(), user: userSchema, ...tokenPair }),
  refresh: z.object({ message: z.string(), ...tokenPair }),
  unlock: z.object({ message: z.string(), unlocked: z.boolean() }),
  loggedOut: z.object({ message: z.string(), loggedOut: z.boolean() }),
};

module.exports = {
  registerBody,
  otpRequestBody,
  otpVerifyBody,
  mpinSetBody,
  mpinVerifyBody,
  mpinUnlockBody,
  refreshTokenBody,
  responses,
};
