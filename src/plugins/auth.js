const fp = require('fastify-plugin');
const jwt = require('jsonwebtoken');
const authRepository = require('../modules/auth/auth.repository');
const AppError = require('../utils/appError');

// Adds three reusable pieces to the app:
//   request.user            - filled in by `authenticate`
//   fastify.authenticate    - preHandler: verifies the Bearer access token
//   fastify.requireRole([]) - preHandler factory: role-based access control
async function authPlugin(fastify) {
  fastify.decorateRequest('user', null);

  fastify.decorate('authenticate', async function authenticate(request) {
    const authHeader = request.headers?.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authorization token required', 401);
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      throw new AppError('Authorization token required', 401);
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err?.name === 'TokenExpiredError') {
        throw new AppError('Access token expired', 401);
      }
      throw new AppError('Invalid access token', 401);
    }

    const user = await authRepository.findUserById(decoded?.userId);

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

  fastify.decorate('requireRole', function requireRole(allowedRoles = []) {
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
