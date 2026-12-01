const fp = require('fastify-plugin');
const createAuthRepository = require('../modules/auth/auth.repository');
const { createTokens } = require('../utils/tokens');
const AppError = require('../utils/appError');

// Adds the authentication building blocks to the app:
//   fastify.tokens          - sign / verify / hash JWTs (see utils/tokens.js)
//   request.user            - filled in by `authenticate`
//   fastify.authenticate    - hook: verifies the Bearer access token, loads the user
//   fastify.requireRole([]) - hook factory: role-based access control (RBAC)
//
// Use them as `onRequest` hooks so they run BEFORE the body is parsed and validated:
//   onRequest: [fastify.authenticate, fastify.requireRole(['HOST'])]
async function authPlugin(fastify) {
  const tokens = createTokens(fastify.config.JWT_SECRET);
  const authRepository = createAuthRepository(fastify.pg);

  fastify.decorate('tokens', tokens);
  fastify.decorateRequest('user', null);

  fastify.decorate('authenticate', async function authenticate(request) {
    const header = request.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError('Authorization token required', 401);
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError('Authorization token required', 401);
    }

    let payload;
    try {
      payload = tokens.verifyAccess(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError('Access token expired', 401);
      }
      throw new AppError('Invalid access token', 401);
    }

    // The database is checked on every request on purpose: it makes suspension instant.
    const user = await authRepository.findUserById(payload.userId);

    if (!user) {
      throw new AppError('User no longer exists', 401);
    }

    if (user.is_suspended) {
      throw new AppError('This account has been suspended', 403);
    }

    request.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      mobile: user.mobile,
      role: user.role,
    };
  });

  fastify.decorate('requireRole', function requireRole(allowedRoles) {
    return async function roleGuard(request) {
      if (!request.user) {
        throw new AppError('Authentication required', 401);
      }

      if (!allowedRoles.includes(request.user.role)) {
        throw new AppError(
          `Forbidden: Access restricted to [${allowedRoles.join(', ')}]`,
          403
        );
      }
    };
  });
}

module.exports = fp(authPlugin, { name: 'auth', dependencies: ['db'] });
