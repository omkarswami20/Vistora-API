function createAdminRepository(pg) {
  return {
    async updateUserSuspension(userId, isSuspended) {
      const { rows } = await pg.query(
        `UPDATE users SET is_suspended = $1 WHERE id = $2
         RETURNING id, name, email, mobile, role, is_suspended, is_verified, created_at`,
        [isSuspended, userId],
      );
      return rows[0] ?? null;
    },
  };
}

module.exports = createAdminRepository;
