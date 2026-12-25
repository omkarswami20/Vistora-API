# Decisions, trade-offs and roadmap

The rules this codebase is meant to keep for years, and why. Add an entry when you decide something
that a new contributor would otherwise have to rediscover. Newest decisions go at the bottom.

## Principles

1. **Fail closed.** A missing setting must disable a risky feature, never enable it
   (fixed OTPs, `/docs`, demo seeding are all off in production unless explicitly enabled).
2. **One place per concern.** Env in `config/env.js`, SQL in repositories, business rules in
   services, HTTP in controllers/routes, OTP delivery behind the OTP provider.
3. **Make the convention a failing build.** Layering is an ESLint rule, formatting is checked in
   CI, SQL the fake database does not know makes tests fail instead of passing silently.
4. **Schema changes are append-only files.** Never edit an applied migration.
5. **Dependency injection over imports.** Modules do not import each other. `index.js` wires them.

## Decisions

### D1. Per-account lockout, in addition to the per-IP rate limit
The IP limit is bypassed by rotating addresses and a 4-digit MPIN has 10,000 values. Failures are
counted on the user row by a single atomic `UPDATE` (no read-modify-write race between parallel
guesses). 5 failures lock the account for 15 minutes (429). Trade-off: an attacker who knows a
victim's mobile can lock them out (denial of service on one account). Accepted: a locked account is
recoverable by waiting, a taken-over account is not. Revisit with CAPTCHA/device binding if abused.

### D2. OTP tickets are single use
The 2-minute ticket proves the OTP step. It carries a `jti`; the first successful exchange inserts
it into `used_otp_tickets`, so replaying it (or using it to overwrite the MPIN) fails, and two
parallel requests have exactly one winner. Only a correct MPIN consumes it, so a typo costs no new OTP.

### D3. The OTP step is a provider, and the fixed provider fails closed
`modules/auth/otp`: `{ send(user), verify(user, otp) }`. The fixed per-role OTPs are a dev/demo
provider. In production, without `ALLOW_FIXED_OTP=true`, OTP login returns 503. To add SMS: implement
the two methods with random, expiring, single-use, hashed codes, and select it in `otp/index.js`.

### D4. Public property details expose the host's name only
`GET /api/properties/:id` needs no login, so email/mobile were scrapable. Removed from the query and
the response schema (two layers). Only active listings are publicly readable. Contact should flow
through bookings once they exist.

### D5. Versioned forward-only migrations in one transaction
`schema_migrations` + numbered SQL files. One transaction per run so a failed deploy is not
half-applied; transaction-scoped advisory lock so it works behind PgBouncer. No down-migrations:
roll forward with a new file (they rarely work in production and are never tested).

### D6. Swagger UI is off in production by default
A public, try-it-out map of the API helps attackers and exposed a real advisory (`@fastify/static`).
Enable with `DOCS_ENABLED=true`, ideally behind network-level access control.

### D7. Plain JavaScript, no ORM
Kept deliberately (small team, raw SQL is explicit and reviewable). Zod validates at every edge. If
the team grows, add JSDoc types or move to TypeScript module by module; do not mix an ORM in.

### D8. Two test layers
Unit tests use a fake `pg`, so they are fast and need nothing installed. Integration tests
(`npm run test:integration`, run in CI) apply the real migrations to a real Postgres and drive the
real app, which covers what a fake cannot: SQL syntax, constraints, transactions and races.
Each run uses its own schema and drops it, so it cannot damage existing tables.

## Accepted trade-offs (known, not forgotten)

| Trade-off | Why accepted | Revisit when |
|---|---|---|
| 404 on unknown mobile / 409 on duplicate (user enumeration) | The frontend depends on these responses | A rate-limited generic response can be coordinated with the frontend |
| Refresh reuse detection revokes all sessions, so two clients refreshing at once log out | Safer default against token theft; the web app takes a cross-tab lock so its tabs never do | Add a short grace window (a few seconds) if users complain |
| The refresh cookie is `SameSite=Strict`, so the app and API must share a site | Strongest default; a host that proxies `/api` gives this for free | `COOKIE_SAMESITE=none` plus the Origin check, accepting that some browsers block it |
| In-memory rate limit counters | One instance today | More than one instance or zero-downtime restarts matter: Redis store |
| DB lookup on every authenticated request | Instant suspension | Read load matters: cache with a short TTL and explicit invalidation |

## Roadmap (backend first, one branch per module)

1. `chore/real-db-tests`: integration tests against real Postgres.
2. `feat/auth-finish`: recheck auth, add `GET /me`.
3. `feat/properties`: update/delete by owner, search and filters, blocked dates. Fix: an unknown
   amenity id returns 500 instead of 400.
4. `feat/bookings`: overlap prevention in the database, price calculation, state machine.
5. `feat/booking-holds`: Redis 10-minute hold on dates.
6. `feat/payments`: Razorpay test mode, signature check, idempotent callbacks.
7. `feat/reviews`: after a completed booking, one per booking.
8. `feat/admin-audit`: moderation, audit log, stats.
9. `feat/notifications-chat`: Socket.IO, saved messages, unread count.
10. `chore/release`: Dockerfile, readiness check, seed data, README, interview guide.

Done so far: 1, 2, 3, 4 and 8. Image upload was added in step 3 (stored in Postgres).

Out of scope: real SMS OTP.

### One account for booking and hosting
Asking people to pick guest or host at sign-up confused them, and one person often does both. Roles are
now `MEMBER` and `ADMIN` (migration 007). Which side of a booking someone is on comes from the booking
itself, and nobody can book their own place.
