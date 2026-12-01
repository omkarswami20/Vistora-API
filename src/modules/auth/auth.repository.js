// Repository = the ONLY place that knows SQL for users and refresh tokens.
// It is a factory: it receives the pg pool, so nothing here depends on a global connection
// and tests can hand in a fake pool.

const USER_COLUMNS =
  'id, name, email, mobile, role, mpin_hash, is_verified, is_suspended, created_at';

function createAuthRepository(pg) {
  // Run a query and return the first row (or null).
  async function one(sql, params) {
    const { rows } = await pg.query(sql, params);
    return rows[0] ?? null;
  }

  return {
    createUser({ name, email, mobile, role }) {
      return one(
        `INSERT INTO users (name, email, mobile, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, mobile, role, is_verified, created_at`,
        [name, email, mobile, role]
      );
    },

    findUserById(userId) {
      return one(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId]);
    },

    findUserByMobile(mobile) {
      return one(`SELECT ${USER_COLUMNS} FROM users WHERE mobile = $1`, [mobile]);
    },

    findUserByEmail(email) {
      return one(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [email]);
    },

    markUserAsVerified(userId) {
      return one(
        `UPDATE users SET is_verified = TRUE WHERE id = $1
         RETURNING id, name, email, mobile, role, is_verified`,
        [userId]
      );
    },

    updateUserMpinHash(userId, mpinHash) {
      return one(
        `UPDATE users SET mpin_hash = $1 WHERE id = $2
         RETURNING id, name, email, mobile, role, is_verified, created_at`,
        [mpinHash, userId]
      );
    },

    // Only the SHA-256 hash of a refresh token is stored, never the token itself.
    createRefreshToken(userId, tokenHash, expiresAt) {
      return one(
        `INSERT INTO refresh_tokens (user_id, token, expires_at)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [userId, tokenHash, expiresAt]
      );
    },

    // Atomic "use once": a single DELETE ... RETURNING removes the token and tells us whether
    // WE removed it. Two parallel requests with the same token cannot both succeed.
    consumeRefreshToken(tokenHash) {
      return one(
        `DELETE FROM refresh_tokens
         WHERE token = $1 AND expires_at > NOW()
         RETURNING user_id`,
        [tokenHash]
      );
    },

    deleteRefreshToken(tokenHash) {
      return one(`DELETE FROM refresh_tokens WHERE token = $1 RETURNING id`, [tokenHash]);
    },

    async deleteRefreshTokensByUserId(userId) {
      await pg.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
    },

    async deleteExpiredRefreshTokens() {
      await pg.query(`DELETE FROM refresh_tokens WHERE expires_at <= NOW()`);
    },
  };
}

module.exports = createAuthRepository;
