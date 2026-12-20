function createAdminController(adminService) {
  return {
    async suspendUser(request) {
      const { is_suspended: isSuspended } = request.body;

      const user = await adminService.setUserSuspension(
        request.user.id,
        request.params.id,
        isSuspended,
      );

      return {
        message: isSuspended ? 'User suspended successfully' : 'User unsuspended successfully',
        user,
      };
    },
  };
}

module.exports = createAdminController;
