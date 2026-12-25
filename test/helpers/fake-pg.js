const bcrypt = require('bcrypt');

// A tiny in-memory stand-in for the pg Pool, so the whole API can be tested with no database.
// It understands exactly the SQL the repositories send and throws on anything else, so a new
// query forces you to teach the fake about it (tests never silently pass on unknown SQL).
async function createFakePg() {
  const mpinHash = await bcrypt.hash('1234', 4); // low cost = fast tests
  const createdAt = new Date('2026-01-01T00:00:00Z');

  const makeUser = (id, name, mobile, role, extra = {}) => ({
    id,
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '')}@test.com`,
    mobile,
    role,
    mpin_hash: role === 'ADMIN' ? null : mpinHash,
    is_verified: true,
    is_suspended: false,
    failed_attempts: 0,
    locked_until: null,
    created_at: createdAt,
    ...extra,
  });

  const state = {
    users: [
      makeUser(1, 'Demo Guest', '9000000002', 'MEMBER'),
      makeUser(2, 'Demo Host', '9000000001', 'MEMBER'),
      makeUser(3, 'Demo Admin', '9000000000', 'ADMIN'),
    ],
    refreshTokens: [],
    usedOtpTickets: [],
    properties: [
      {
        id: 1,
        host_id: 2,
        title: 'Sea View Villa',
        description: null,
        location: 'Goa',
        price_per_night: '8500.00',
        max_guests: 6,
        is_active: true,
        created_at: createdAt,
      },
      {
        id: 2,
        host_id: 2,
        title: 'Closed Cottage',
        description: null,
        location: 'Manali',
        price_per_night: '3000.00',
        max_guests: 2,
        is_active: false,
        created_at: createdAt,
      },
    ],
    nextUserId: 4,
    failAll: false, // simulate the database being down
  };

  const publicColumns = ({ id, name, email, mobile, role, is_verified, created_at }) => ({
    id,
    name,
    email,
    mobile,
    role,
    is_verified,
    created_at,
  });

  async function query(sql, params = []) {
    if (state.failAll) {
      throw new Error('connection refused (simulated)');
    }

    const q = sql.replace(/\s+/g, ' ').trim();
    const [p1, p2, p3, p4] = params;
    const rows = (list) => ({ rows: list });

    if (/FROM amenities ORDER BY name/.test(q))
      return rows([
        { id: 2, name: 'Kitchen' },
        { id: 1, name: 'WiFi' },
      ]);

    if (/^SELECT NOW\(\)/.test(q)) return rows([{ connected_at: new Date() }]);

    if (/FROM users WHERE mobile = \$1/.test(q))
      return rows(state.users.filter((u) => u.mobile === p1));
    if (/FROM users WHERE email = \$1/.test(q))
      return rows(state.users.filter((u) => u.email === p1));
    if (/FROM users WHERE id = \$1/.test(q)) return rows(state.users.filter((u) => u.id === p1));

    if (/^INSERT INTO users/.test(q)) {
      const user = makeUser(state.nextUserId++, p1, p3, p4, {
        email: p2,
        mpin_hash: null,
        is_verified: false,
      });
      state.users.push(user);
      return rows([publicColumns(user)]);
    }

    if (/^UPDATE users SET is_verified/.test(q)) {
      const user = state.users.find((u) => u.id === p1);
      user.is_verified = true;
      return rows([publicColumns(user)]);
    }

    if (/^UPDATE users SET mpin_hash/.test(q)) {
      const user = state.users.find((u) => u.id === p2);
      user.mpin_hash = p1;
      return rows([publicColumns(user)]);
    }

    if (/^INSERT INTO audit_logs/.test(q)) return rows([]);

    if (/^UPDATE users SET is_suspended/.test(q)) {
      const user = state.users.find((u) => u.id === p2);
      user.is_suspended = p1;
      return rows([{ ...publicColumns(user), is_suspended: user.is_suspended }]);
    }

    if (/^UPDATE users SET failed_attempts = CASE/.test(q)) {
      const user = state.users.find((u) => u.id === p1);
      const next = user.failed_attempts + 1;
      if (next >= p2) {
        user.failed_attempts = 0;
        user.locked_until = p3;
      } else {
        user.failed_attempts = next;
      }
      return rows([{ failed_attempts: user.failed_attempts, locked_until: user.locked_until }]);
    }

    if (/^UPDATE users SET failed_attempts = 0/.test(q)) {
      const user = state.users.find((u) => u.id === p1);
      user.failed_attempts = 0;
      user.locked_until = null;
      return rows([]);
    }

    if (/^INSERT INTO used_otp_tickets/.test(q)) {
      if (state.usedOtpTickets.some((t) => t.jti === p1)) return rows([]); // ON CONFLICT DO NOTHING
      state.usedOtpTickets.push({ jti: p1, expires_at: p2 });
      return rows([{ jti: p1 }]);
    }

    if (/^DELETE FROM used_otp_tickets/.test(q)) return rows([]);

    if (/^INSERT INTO refresh_tokens/.test(q)) {
      state.refreshTokens.push({ user_id: p1, token: p2, expires_at: p3 });
      return rows([{ id: state.refreshTokens.length }]);
    }

    if (/^DELETE FROM refresh_tokens WHERE token = \$1 AND expires_at > NOW\(\)/.test(q)) {
      const index = state.refreshTokens.findIndex(
        (t) => t.token === p1 && t.expires_at > new Date(),
      );
      if (index === -1) return rows([]);
      const [removed] = state.refreshTokens.splice(index, 1);
      return rows([{ user_id: removed.user_id }]);
    }

    if (/^DELETE FROM refresh_tokens WHERE token = \$1/.test(q)) {
      const index = state.refreshTokens.findIndex((t) => t.token === p1);
      if (index === -1) return rows([]);
      state.refreshTokens.splice(index, 1);
      return rows([{ id: 1 }]);
    }

    if (/^DELETE FROM refresh_tokens WHERE user_id = \$1/.test(q)) {
      state.refreshTokens = state.refreshTokens.filter((t) => t.user_id !== p1);
      return rows([]);
    }

    if (/^DELETE FROM refresh_tokens WHERE expires_at/.test(q)) return rows([]);

    // Edit / delete. Images and amenities are exercised against real Postgres only.
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(q)) return rows([]);
    if (
      /^SELECT \* FROM properties WHERE id = \$1 AND host_id = \$2 AND deleted_at IS NULL FOR UPDATE/.test(
        q,
      )
    )
      return rows(state.properties.filter((x) => x.id === p1 && x.host_id === p2));
    if (/^SELECT 1 FROM bookings/.test(q)) return rows([]);
    if (/^WITH removed AS \( UPDATE properties SET deleted_at/.test(q)) {
      const index = state.properties.findIndex((x) => x.id === p1 && x.host_id === p2);
      if (index === -1) return rows([]);
      state.properties.splice(index, 1);
      return rows([{ id: p1 }]);
    }
    if (/^UPDATE properties SET/.test(q)) {
      const property = state.properties.find((x) => x.id === p1);
      for (const [, column, n] of q.matchAll(/(\w+) = \$(\d+)/g)) {
        if (column !== 'id') property[column] = params[n - 1];
      }
      property.price_per_night = String(property.price_per_night);
      return rows([property]);
    }
    if (/FROM property_images WHERE property_id = \$1|FROM amenities a JOIN/.test(q))
      return rows([]);
    if (/^SELECT 1 FROM properties WHERE host_id/.test(q)) return rows([]);

    // One property by id. The fake only does what the SQL says: it applies the is_active filter
    // and returns the host's contact columns ONLY if the query asks for them, so these tests
    // fail if someone re-adds host_email / host_mobile or drops the is_active condition.
    if (/^SELECT p\.\*, u\.name AS host_name/.test(q) && /WHERE p.id = \$1/.test(q)) {
      const property = state.properties.find((x) => x.id === p1);
      if (!property || (/p.is_active = TRUE/.test(q) && !property.is_active)) return rows([]);
      const host = state.users.find((u) => u.id === property.host_id);
      return rows([
        {
          ...property,
          host_name: host.name,
          ...(/host_email/.test(q) && { host_email: host.email }),
          ...(/host_mobile/.test(q) && { host_mobile: host.mobile }),
          images: [],
          amenities: [],
        },
      ]);
    }

    // Public search (no results in the fake database; real filtering is tested on Postgres)
    if (/^SELECT COUNT\(\*\)::int AS total FROM properties/.test(q)) return rows([{ total: 0 }]);
    if (/^SELECT p.id, p.title, .* LIMIT/.test(q)) return rows([]);

    throw new Error(`fake-pg: unhandled SQL -> ${q}`);
  }

  return {
    query,
    // Statements are applied immediately: rollback is only tested against real Postgres.
    connect: async () => ({ query, release() {} }),
    end: async () => {},
    state,
  };
}

module.exports = { createFakePg };
