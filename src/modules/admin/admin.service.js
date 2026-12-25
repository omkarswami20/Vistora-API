const AppError = require('../../utils/appError');

function createAdminService({ adminRepository, authRepository }) {
  const label = (user) => `${user.name} (#${user.id})`;

  // The user an admin is about to act on. Admin accounts are off limits.
  async function manageableUser(adminUserId, targetUserId) {
    if (adminUserId === targetUserId) {
      throw new AppError('Admins cannot suspend their own account', 400);
    }
    const user = await authRepository.findUserById(targetUserId);
    if (!user) throw new AppError('User not found', 404);
    if (user.role === 'ADMIN') throw new AppError('Cannot change an administrator account', 403);
    return user;
  }

  return {
    async setUserSuspension(adminUserId, targetUserId, isSuspended) {
      const target = await manageableUser(adminUserId, targetUserId);
      const updated = await adminRepository.updateUserSuspension(targetUserId, isSuspended);

      // A suspended user is logged out everywhere immediately.
      if (isSuspended) await authRepository.deleteRefreshTokensByUserId(targetUserId);

      await adminRepository.addAudit(
        adminUserId,
        isSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
        label(target),
      );
      return updated;
    },

    // For a forgotten MPIN: after the admin has checked who is asking, the user sets a new one at
    // the next OTP login.
    async resetMpin(adminUserId, targetUserId) {
      const target = await manageableUser(adminUserId, targetUserId);
      await adminRepository.clearMpin(targetUserId);
      await authRepository.deleteRefreshTokensByUserId(targetUserId);
      await adminRepository.addAudit(adminUserId, 'MPIN_RESET', label(target));
    },

    async setPropertyHidden(adminUserId, propertyId, hidden) {
      const property = await adminRepository.setPropertyHidden(propertyId, hidden);
      if (!property) throw new AppError('Property not found', 404);
      await adminRepository.addAudit(
        adminUserId,
        hidden ? 'LISTING_HIDDEN' : 'LISTING_RESTORED',
        `${property.title} (#${property.id})`,
      );
    },

    stats: () => adminRepository.stats(),
    listUsers: (filters) => adminRepository.listUsers(filters),
    listProperties: (filters) => adminRepository.listProperties(filters),
    listAudit: () => adminRepository.listAudit(),
  };
}

module.exports = createAdminService;
