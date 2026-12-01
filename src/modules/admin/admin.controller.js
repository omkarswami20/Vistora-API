const adminService = require('./admin.service');

async function suspendUser(request) {
  const adminUserId = request.user?.id ?? null;
  const targetUserId = request.params?.id ?? null;
  const isSuspended = request.body?.is_suspended;

  const user = await adminService.setUserSuspension(adminUserId, targetUserId, isSuspended);

  return {
    message: isSuspended ? 'User suspended successfully' : 'User unsuspended successfully',
    user: user ?? null,
  };
}

module.exports = { suspendUser };
