const fp = require('fastify-plugin');
const cors = require('@fastify/cors');
const helmet = require('@fastify/helmet');
const cookie = require('@fastify/cookie');
const rateLimit = require('@fastify/rate-limit');

// Cross-cutting HTTP security: CORS allow-list, secure headers, cookies, rate limiting.
async function securityPlugin(fastify) {
  const { corsOrigins } = fastify.config;

  await fastify.register(cors, {
    // Only the browser origins in the allow-list may call the API.
    // Requests with no Origin header (curl, Postman, mobile apps, server-to-server) are not
    // browser cross-site requests, so CORS does not apply to them.
    origin: (origin, callback) => callback(null, !origin || corsOrigins.includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  });

  // Secure response headers (X-Content-Type-Options, HSTS, X-Frame-Options, ...).
  // CSP is off because this is a JSON API and Swagger UI needs inline scripts.
  await fastify.register(helmet, { contentSecurityPolicy: false });

  await fastify.register(cookie);

  // global: false -> only routes that opt in (OTP / MPIN endpoints) are rate limited.
  // The store is in memory: fine for one instance, use Redis when you run several.
  await fastify.register(rateLimit, { global: false });
}

module.exports = fp(securityPlugin, { name: 'security' });
