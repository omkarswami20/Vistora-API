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

    async resetMpin(request) {
      await adminService.resetMpin(request.user.id, request.params.id);
      return { message: 'MPIN reset. The user sets a new one at the next login' };
    },

    async setVisibility(request) {
      const { hidden } = request.body;
      await adminService.setPropertyHidden(request.user.id, request.params.id, hidden);
      return { message: hidden ? 'Listing hidden' : 'Listing restored' };
    },

    async stats() {
      return { stats: await adminService.stats() };
    },

    async users(request) {
      return { users: await adminService.listUsers(request.query) };
    },

    async properties(request) {
      return { properties: await adminService.listProperties(request.query) };
    },

    async audit() {
      return { entries: await adminService.listAudit() };
    },
  };
}

module.exports = createAdminController;
