const { z } = require('zod');

// Every environment variable the app reads is declared (and validated) here, once.
// The app refuses to start if something is missing or malformed, instead of failing
// later with a confusing error in the middle of a request.
const boolFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DB_HOST: z.string().min(1, 'DB_HOST is required'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: z.string().min(1, 'DB_NAME is required'),
  DB_USER: z.string().min(1, 'DB_USER is required'),
  DB_PASSWORD: z.string().min(1, 'DB_PASSWORD is required'),
  DB_SSL: boolFromString.default(false),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),

  // Comma-separated list of browser origins allowed by CORS, e.g. "https://app.example.com"
  CLIENT_URL: z.string().optional(),
  // Set to true when running behind a reverse proxy / load balancer so the real client IP is used
  TRUST_PROXY: boolFromString.default(false),

  // Brute-force protection: after this many wrong OTP / MPIN attempts the account is locked.
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  AUTH_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),

  // Fixed per-role OTPs (see modules/auth/otp). On by default outside production, OFF in
  // production unless you set ALLOW_FIXED_OTP=true on purpose (e.g. for a demo environment).
  ALLOW_FIXED_OTP: boolFromString.optional(),
});

function loadConfig(env = process.env, { loadDotenv = true } = {}) {
  if (loadDotenv) {
    require('dotenv').config({ quiet: true });
  }

  const result = envSchema.safeParse(env);

  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  const config = result.data;

  return {
    ...config,
    isProduction: config.NODE_ENV === 'production',
    fixedOtpEnabled: config.ALLOW_FIXED_OTP ?? config.NODE_ENV !== 'production',
    // Browser origins allowed to call the API (CORS allow-list)
    corsOrigins: [
      ...(config.CLIENT_URL ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
      ...(config.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://localhost:3000']),
    ],
  };
}

module.exports = { loadConfig };
