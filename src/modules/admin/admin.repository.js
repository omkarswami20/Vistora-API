function createAdminRepository(pg) {
  const rows = async (sql, params) => (await pg.query(sql, params)).rows;
  const one = async (sql, params) => (await rows(sql, params))[0] ?? null;

  return {
    updateUserSuspension(userId, isSuspended) {
      return one(
        `UPDATE users SET is_suspended = $1 WHERE id = $2
         RETURNING id, name, email, mobile, role, is_suspended, is_verified, created_at`,
        [isSuspended, userId],
      );
    },

    clearMpin(userId) {
      return one(
        `UPDATE users SET mpin_hash = NULL, failed_attempts = 0, locked_until = NULL
         WHERE id = $1 RETURNING id`,
        [userId],
      );
    },

    stats() {
      return one(`SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'MEMBER')::int AS members,
        (SELECT COUNT(DISTINCT host_id) FROM properties WHERE deleted_at IS NULL)::int AS hosts,
        (SELECT COUNT(*) FROM users WHERE is_suspended)::int AS suspended,
        (SELECT COUNT(*) FROM properties WHERE deleted_at IS NULL)::int AS listings,
        (SELECT COUNT(*) FROM properties WHERE deleted_at IS NULL AND admin_hidden)::int AS hidden,
        (SELECT COUNT(*) FROM bookings WHERE status = 'PENDING')::int AS pending_bookings,
        (SELECT COUNT(*) FROM bookings WHERE status = 'CONFIRMED')::int AS confirmed_bookings,
        (SELECT COALESCE(SUM(total_price), 0) FROM bookings WHERE status = 'CONFIRMED')::text
          AS booked_value`);
    },

    listUsers({ q, role }) {
      return rows(
        `SELECT id, name, email, mobile, role, is_suspended, is_verified, created_at FROM users
         WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%'
                OR mobile LIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR role = $2)
         ORDER BY id DESC LIMIT 100`,
        [q ?? null, role ?? null],
      );
    },

    listProperties({ q }) {
      return rows(
        `SELECT p.id, p.title, p.location, p.price_per_night, p.is_active, p.admin_hidden,
           u.name AS host_name, u.is_suspended AS host_suspended
         FROM properties p JOIN users u ON u.id = p.host_id
         WHERE p.deleted_at IS NULL
           AND ($1::text IS NULL OR p.title ILIKE '%' || $1 || '%'
                OR p.location ILIKE '%' || $1 || '%' OR u.name ILIKE '%' || $1 || '%')
         ORDER BY p.id DESC LIMIT 100`,
        [q ?? null],
      );
    },

    setPropertyHidden(propertyId, hidden) {
      return one(
        `UPDATE properties SET admin_hidden = $2 WHERE id = $1 AND deleted_at IS NULL
         RETURNING id, title`,
        [propertyId, hidden],
      );
    },

    async addAudit(actorId, action, target) {
      await pg.query('INSERT INTO audit_logs (actor_id, action, target) VALUES ($1, $2, $3)', [
        actorId,
        action,
        target,
      ]);
    },

    listAudit() {
      return rows(
        `SELECT a.id, a.action, a.target, a.created_at, u.name AS actor_name
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.id DESC LIMIT 100`,
      );
    },
  };
}

module.exports = createAdminRepository;
