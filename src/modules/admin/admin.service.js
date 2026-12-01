const AppError = require('../../utils/appError');

function createAdminService({ adminRepository, authRepository }) {
  return {
    async setUserSuspension(adminUserId, targetUserId, isSuspended) {
      if (adminUserId === targetUserId) {
        throw new AppError('Admins cannot suspend their own account', 400);
      }

      const targetUser = await authRepository.findUserById(targetUserId);

      if (!targetUser) {
        throw new AppError('User not found', 404);
      }
      if (targetUser.role === 'ADMIN') {
        throw new AppError('Cannot suspend an administrator account', 403);
      }

      const updatedUser = await adminRepository.updateUserSuspension(targetUserId, isSuspended);

      // A suspended user is logged out everywhere immediately.
      if (isSuspended) {
        await authRepository.deleteRefreshTokensByUserId(targetUserId);
      }

      return updatedUser;
    },
  };
}

module.exports = createAdminService;
