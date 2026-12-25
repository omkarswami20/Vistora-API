const { z } = require('zod');

// ---------- request field rules ----------
const mobileSchema = z
  .string()
  .trim()
  .regex(/^\d{10,15}$/, 'Mobile must contain 10 to 15 digits')
  .meta({ description: '10 to 15 digits', examples: ['9000000002'] });

const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{5,6}$/, 'OTP must contain 5 or 6 digits')
  .meta({ description: '5 or 6 digit code', examples: ['123456'] });

const mpinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, 'MPIN must contain exactly 4 digits')
  .meta({ description: '4 digit PIN', examples: ['1234'] });

// ---------- response building blocks (shared by several modules) ----------
// pg returns timestamps as JS Dates and JSON.stringify turns a Date into an ISO string on the
// wire. The .meta() only tells Swagger to document the field as a date-time string.
const isoDate = z.date().meta({ type: 'string', format: 'date-time' });

// A DATE column, always selected as text so no time zone can shift the day.
const calendarDate = z.string().meta({ format: 'date' });

// The public shape of a user. The response serializer drops every other column
// (mpin_hash can never leak, even if a query returns it by mistake).
const userSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  mobile: z.string(),
  role: z.enum(['GUEST', 'HOST', 'ADMIN']),
  is_verified: z.boolean(),
  is_suspended: z.boolean().optional(),
  created_at: isoDate.optional(),
});

// Same shape for every 4xx / 5xx the API returns.
const errorResponseSchema = z.object({
  message: z.string(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});

const errorResponses = {
  '4xx': errorResponseSchema,
  '5xx': errorResponseSchema,
};

module.exports = {
  mobileSchema,
  otpSchema,
  mpinSchema,
  isoDate,
  calendarDate,
  userSchema,
  errorResponses,
};
