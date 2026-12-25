const { z } = require('zod');

// Every environment variable the app reads is declared (and validated) here, once.
// The app refuses to start if something is missing or malformed, instead of failing
// later with a confusing error in the middle of a request.
const boolFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

// `LLM_API_KEY=` left empty in .env means "not set".
const optionalSetting = (schema) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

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

  // Swagger UI at /docs. On outside production, OFF in production unless DOCS_ENABLED=true:
  // a public, try-it-out API map is a gift to attackers.
  DOCS_ENABLED: boolFromString.optional(),
  // Public base URL shown in the docs (e.g. https://api.example.com). Defaults to localhost.
  PUBLIC_URL: z.string().url().optional(),

  // SameSite of the refresh-token cookie. "strict" works when the app and the API share a site
  // (one domain, sibling subdomains, or a host that proxies /api). "none" is only for an app on an
  // unrelated domain, and browsers that block third-party cookies will still drop it.
  COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).default('strict'),

  // Brute-force protection: after this many wrong OTP / MPIN attempts the account is locked.
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  AUTH_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),

  // Fixed per-role OTPs (see modules/auth/otp). On by default outside production, OFF in
  // production unless you set ALLOW_FIXED_OTP=true on purpose (e.g. for a demo environment).
  ALLOW_FIXED_OTP: boolFromString.optional(),

  // Shows a "demo mode" notice, with the fixed OTP, on the login screen. Off unless asked for,
  // and it does nothing when fixed OTPs are disabled.
  DEMO_MODE: boolFromString.default(false),

  // AI listing descriptions, through any OpenAI-compatible API. Off unless all three are set.
  LLM_API_KEY: optionalSetting(z.string()),
  LLM_BASE_URL: optionalSetting(z.string().url()),
  LLM_MODEL: optionalSetting(z.string()),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1).default(15000),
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
  const isProduction = config.NODE_ENV === 'production';

  // CORS allow-list: configured origins, plus the usual dev servers outside production.
  const corsOrigins = [
    ...(config.CLIENT_URL ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    ...(isProduction ? [] : ['http://localhost:5173', 'http://localhost:3000']),
  ];

  const fixedOtpEnabled = config.ALLOW_FIXED_OTP ?? !isProduction;

  return {
    ...config,
    isProduction,
    fixedOtpEnabled,
    demoMode: config.DEMO_MODE && fixedOtpEnabled,
    docsEnabled: config.DOCS_ENABLED ?? !isProduction,
    corsOrigins,
    // Secure = HTTPS only. Always in production; SameSite=None is refused by browsers without it.
    sessionCookie: {
      sameSite: config.COOKIE_SAMESITE,
      secure: isProduction || config.COOKIE_SAMESITE === 'none',
    },
    warnings: collectWarnings(env, config, { isProduction, corsOrigins, fixedOtpEnabled }),
  };
}

// Settings that are valid but probably a mistake. They never stop the app (some are legitimate);
// server.js prints them at startup so they are seen instead of discovered during an incident.
function collectWarnings(env, config, { isProduction, corsOrigins, fixedOtpEnabled }) {
  const warnings = [];

  if (!env.NODE_ENV) {
    warnings.push(
      'NODE_ENV is not set, assuming "development". Set NODE_ENV=production when deploying.',
    );
  }
  if (config.DEMO_MODE && !fixedOtpEnabled) {
    warnings.push('DEMO_MODE=true has no effect: fixed OTPs are off (see ALLOW_FIXED_OTP).');
  }
  if (isProduction) {
    if (!config.DB_SSL) {
      warnings.push('DB_SSL is false in production: database traffic is not encrypted.');
    }
    if (!config.TRUST_PROXY) {
      warnings.push(
        'TRUST_PROXY is false in production: behind a load balancer every client shares one IP, ' +
          'so rate limiting treats them as one user. Set TRUST_PROXY=true if you are behind a proxy.',
      );
    }
    if (corsOrigins.length === 0) {
      warnings.push('CLIENT_URL is empty in production: browsers will be blocked by CORS.');
    }
    if (config.ALLOW_FIXED_OTP) {
      warnings.push('ALLOW_FIXED_OTP=true in production: anyone can log in with the fixed OTPs.');
    }
    if (config.COOKIE_SAMESITE === 'none') {
      warnings.push(
        'COOKIE_SAMESITE=none: the session cookie is sent on cross-site requests, and browsers ' +
          'that block third-party cookies will not keep users signed in. Prefer proxying /api.',
      );
    }
    if (config.DOCS_ENABLED) {
      warnings.push('DOCS_ENABLED=true in production: the API map at /docs is public.');
    }
  }

  return warnings;
}

module.exports = { loadConfig };
