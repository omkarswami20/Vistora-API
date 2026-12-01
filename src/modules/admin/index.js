const createAuthRepository = require('../auth/auth.repository');
const createAdminRepository = require('./admin.repository');
const createAdminService = require('./admin.service');
const createAdminController = require('./admin.controller');
const adminRoutes = require('./admin.routes');

// Admin needs user lookups and refresh-token revocation, which live in the auth repository.
// Repositories are cheap, stateless factories over the same pool, so we build another one here.
async function adminModule(fastify) {
  const adminService = createAdminService({
    adminRepository: createAdminRepository(fastify.pg),
    authRepository: createAuthRepository(fastify.pg),
  });

  await fastify.register(adminRoutes, { controller: createAdminController(adminService) });
}

module.exports = adminModule;
