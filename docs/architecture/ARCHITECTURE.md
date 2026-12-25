# Vistora API: Architecture Reference

> The current code is **Fastify 5 + PostgreSQL, plain JavaScript**. The older documents in this
> folder (`SYSTEM_FLOW_AND_ARCHITECTURE.md`, `ANSWER.md`, ...) were written for the Express version:
> the *product* and *auth flow* explanations are still correct, the *code* parts are not.
> Interview preparation: [`FASTIFY_INTERVIEW_GUIDE.md`](../interview/FASTIFY_INTERVIEW_GUIDE.md).

## 1. The big picture

```
 Vue / mobile client
        |  HTTPS + JSON
        v
 +-----------------------------------------------------------+
 |  Fastify app  (src/app.js : buildApp)                     |
 |                                                           |
 |  plugins/   infrastructure (registered once, shared)      |
 |    error-handler . security(CORS, helmet, cookie, rate    |
 |    limit) . db(pg pool) . auth(tokens, authenticate,      |
 |    requireRole) . swagger                                 |
 |                                                           |
 |  modules/   features (each one is a Fastify plugin)       |
 |    health . auth . properties . admin                     |
 +-----------------------------+-----------------------------+
                               |  parameterized SQL ($1, $2 ...)
                               v
                     PostgreSQL (Neon, pooled)
```

One rule explains the whole codebase: **dependencies point inward and are injected, never imported
as globals.** The database pool is created once, decorated onto the app as `fastify.pg`, and handed
down: `pg -> repository -> service -> controller -> routes`.

## 2. Folder map

```
src/
  app.js              buildApp({ config, pg }) factory. Does NOT listen.
  server.js           loads config, builds the app, checks the DB, listens, graceful shutdown
  index.js            entry point (requires server.js)

  config/
    env.js            ALL environment variables, validated with Zod. App refuses to start if invalid.
    db.js             createPool(config): pg Pool factory (verified TLS, pool size)

  plugins/            INFRASTRUCTURE (fastify-plugin "fp": decorators visible app-wide)
    index.js          registers everything below in the right order
    error-handler.js  the ONE place errors become HTTP responses
    security.js       CORS allow-list, helmet, cookies, rate-limit
    db.js             decorates fastify.pg, closes the pool on shutdown
    auth.js           fastify.tokens, request.user, fastify.authenticate, fastify.requireRole()
    swagger.js        OpenAPI + Swagger UI (/docs), generated from the Zod schemas

  modules/            FEATURES (plain plugins: encapsulated, mounted under a URL prefix)
    index.js          registers every module + its prefix (the only place app.js looks)
    <feature>/
      index.js        COMPOSITION ROOT: builds repo -> service -> controller, registers routes
      <f>.routes.js   URL + schema (validation, docs, response) + hooks + handler
      <f>.controller.js  thin HTTP adapter (request in, reply out). No business rules.
      <f>.service.js  business rules. No HTTP, no SQL.
      <f>.repository.js  the ONLY place with SQL for this feature
      <f>.schemas.js  Zod schemas: request bodies/params/query AND responses

  utils/              appError.js . tokens.js (JWT + hashing) . banner.js
  validators/         common.validation.js: shared Zod pieces (mobile, mpin, userSchema, errors)
  db/                 migrate.js + migrations/NNN_*.sql . seed.js  (npm run migrate / seed)

test/                 node:test suite, runs with NO database (fake pg)  ->  npm test
docs/                 this file, the interview guide, product docs
```

## 3. The layers and their rules

| Layer | Knows about | Must NOT know about | Example |
|---|---|---|---|
| **routes** | URLs, Zod schemas, hooks | business rules, SQL | `onRequest: [authenticate, requireRole(['HOST'])]` |
| **controller** | `request`, `reply`, status codes | SQL, hashing, JWT | `return reply.code(201).send(...)` |
| **service** | business rules, `AppError` | `request`/`reply`, SQL | "a suspended user cannot log in" |
| **repository** | SQL, `pg` | HTTP, business rules | `DELETE ... RETURNING user_id` |
| **plugins** | cross-cutting infrastructure | feature logic | CORS, auth hook, error format |

Why this split: each layer can be **tested alone** (the service tests need no HTTP, the HTTP tests
need no database), and a change stays local (swap Express for Fastify: only routes/controllers/
plugins changed; services, repositories and SQL did not).

## 4. Dependency injection: how the pieces get wired

`modules/auth/index.js` is the *composition root* of the auth module:

```js
async function authModule(fastify) {
  const authRepository = createAuthRepository(fastify.pg);          // needs the pool
  const authService = createAuthService({                            // needs repo + tokens + config
    authRepository, tokens: fastify.tokens, config: fastify.config, logger: fastify.log,
  });
  await fastify.register(authRoutes, { controller: createAuthController(authService) });
}
```

Every layer is a **factory function** that receives what it needs. There are no `require('db')`
singletons inside services or repositories. Consequence: the test suite calls
`buildApp({ config, pg: fakePg })` and the *real* app runs against an in-memory fake database.

(For a much larger app you would add a DI container such as `@fastify/awilix`. At this size,
explicit factories are clearer and need no library.)

## 5. Plugin graph and encapsulation

```
buildApp()
 |-- decorate config, set Zod validator + serializer, onResponse request-log hook
 |-- plugins (fp, order matters)
 |     error-handler -> security -> db -> auth -> swagger
 '-- modules
       |-- health
       |-- auth        (prefix /api/auth)
       |-- properties  (prefix /api/properties)
       '-- admin       (prefix /api/admin)
```

- **`fp` (fastify-plugin)** on infrastructure plugins: their decorators (`fastify.pg`,
  `fastify.authenticate`) and the error handler must be visible to *every* module.
- **Plain plugins** for features: they are *encapsulated*. A hook or decorator added inside the auth
  module never affects properties or admin.
- `auth` declares `dependencies: ['db']`: Fastify checks the order for you.
- Swagger is registered **before** the modules because it collects route schemas as routes appear.

## 6. Request lifecycle (what actually happens)

`PATCH /api/admin/users/5/suspend`

```
1. Routing            find-my-way matches the route
2. onRequest          authenticate   -> verify Bearer JWT, load user from DB, reject suspended
                      requireRole    -> 403 unless ADMIN
3. (body is parsed)   JSON -> object (400 on malformed JSON)
4. Validation         Zod: params.id coerced to a positive int, body {is_suspended: boolean}
                      -> 400 { message: 'Validation failed', errors: [{field, message}] }
5. preHandler         (none here)
6. Handler            controller -> service -> repository (SQL)
7. Serialization      Zod response schema: only declared fields leave the server
8. onResponse         one log line: "PATCH /api/admin/users/5/suspend 200 14ms"

Any throw in steps 2-6 -> setErrorHandler -> { message } with the right status code.
```

Why auth runs in **`onRequest`**, before parsing and validation: unauthenticated callers are
rejected cheaply (no body parsing, no validation work), and the response never reveals which fields
of a protected route are valid.

## 7. Validation, serialization and docs: one schema language

Zod is the single source of truth (via `fastify-type-provider-zod`):

```
Zod schema ──► validates the request   (Fastify validation step)
          ├──► serializes the response (drops undeclared fields, e.g. can never leak mpin_hash)
          └──► generates Swagger       (/docs, always in sync with the real behavior)
```

Error shape is unchanged from the Express version:
`{ "message": "Validation failed", "errors": [{ "field": "email", "message": "..." }] }`.

## 8. Authentication design

```
register ──► otp/request ──► otp/verify ──┬─ ADMIN ──────────────► access + refresh tokens
 (GUEST/HOST)  (dev: fixed OTP per role)   └─ GUEST/HOST ─► otpTicket (2 min)
                                                                  |
                              mpin/set (first time) or mpin/verify ◄┘
                                                |
                                      access (15 min) + refresh (7 days, HttpOnly cookie)
```

| Decision | Why |
|---|---|
| **Three JWT signing keys** derived from `JWT_SECRET` with HMAC (`access`, `refresh`, `otp-ticket`) | A token for one purpose can never verify as another (an OTP ticket is useless as an access token), with no extra env vars |
| **Refresh token only in an HttpOnly cookie** (`Path=/api/auth`, `SameSite=Strict`, `Secure` in production) | Page scripts cannot read it, so an XSS bug cannot copy a 7-day session. The access token stays in the app's memory |
| **Origin check on the cookie routes** | CSRF: a browser cannot fake `Origin`, so another website cannot use or plant the cookie. See [auth module](../modules/auth.md) |
| **Refresh token stored as SHA-256 hash** | A leaked database cannot be replayed. SHA-256 (not bcrypt) is right here: the token is long and random, and we must look it up by its hash |
| **Single-use refresh (rotation)** via one atomic `DELETE ... RETURNING` | Two parallel requests cannot both succeed (no check-then-delete race) |
| **Reuse detection**: valid signature but not in the DB -> revoke all of that user's sessions | A replayed old token may mean theft |
| **`jti` (random id) in every refresh token** | Two tokens issued in the same second are still different |
| **DB lookup on every authenticated request** | Suspension takes effect instantly. Cost: one indexed query per request (trade-off vs fully stateless JWT) |
| **MPIN hashed with bcrypt (cost 10)** | A 4-digit PIN is low-entropy, so use a slow hash and rate-limit it |
| **ADMIN cannot self-register** (`role` enum is GUEST/HOST) | Admin accounts are seeded only |
| **OTP/MPIN routes limited to 5 req/min/IP** | Slows brute force. In-memory store: fine for one instance, use Redis for many |
| **Per-account lockout**: wrong OTP/MPIN attempts are counted on the user row by one atomic `UPDATE`; `AUTH_MAX_FAILED_ATTEMPTS` (5) failures lock the account for `AUTH_LOCK_MINUTES` (15) with HTTP 429 | The IP limit alone is bypassed by rotating IPs, and a 4-digit MPIN has only 10,000 values. A correct login resets the counter |
| **OTP ticket is single use**: its `jti` is inserted into `used_otp_tickets` (primary key) when it is exchanged | A ticket cannot be replayed to log in again or to overwrite the MPIN; parallel use has exactly one winner. A typo does not burn it (only a correct MPIN consumes it) |
| **OTP step is an injected provider** (`modules/auth/otp`) | The fixed per-role OTPs are one provider, on outside production. In production they need an explicit `ALLOW_FIXED_OTP=true`; otherwise OTP login answers 503 (fails closed). A real SMS provider is a new file with `send(user)` / `verify(user, otp)` |

## 9. Database

Tables: `users`, `refresh_tokens`, `properties`, `property_images`, `amenities`,
`property_amenities`, `availability` (see `src/db/migrations/`, applied by `npm run migrate`).

- Raw parameterized SQL only (`$1, $2`): values travel separately from the query text, which is what
  prevents SQL injection.
- **Transaction** for creating a property + images + amenities (`BEGIN` ... `COMMIT`, `ROLLBACK` on
  error, `client.release()` in `finally`): no half-created listings.
- **One query for nested data**: `JSON_AGG(...) FILTER (WHERE ...)` returns a property with images
  and amenities together. `DISTINCT` is needed when two one-to-many joins multiply rows.
- Bulk insert with `UNNEST($2::text[])`; idempotent insert with `ON CONFLICT DO NOTHING`.
- Pagination on the public list: `LIMIT $1 OFFSET $2`, capped at 100 by the Zod query schema.
- Postgres unique-violation (`23505`) is mapped to HTTP 409 by the error handler.
- Neon's `-pooler` host runs PgBouncer in transaction mode. That is why the code uses no
  session-level features (`SET`, named prepared statements, session advisory locks).
- **Migrations** (`src/db/migrate.js`): numbered files in `src/db/migrations`, applied once each,
  in order, recorded in `schema_migrations`. One transaction per run (all or nothing) guarded by a
  transaction-scoped advisory lock (works through PgBouncer). Never edit an applied file; add a new
  one. `001`/`002` are idempotent, so databases made by the old scripts adopt the runner safely.

## 10. Configuration (`src/config/env.js`)

| Variable | Required | Default | Notes |
|---|---|---|---|
| `DB_HOST` `DB_NAME` `DB_USER` `DB_PASSWORD` | yes | | |
| `DB_PORT` | no | 5432 | |
| `DB_SSL` | no | false | `true` for Neon / Aiven (certificate is verified) |
| `DB_POOL_MAX` | no | 10 | max connections in this process |
| `JWT_SECRET` | yes | | at least 16 characters |
| `PORT` | no | 5000 | |
| `CLIENT_URL` | no | | comma-separated browser origins for CORS (**set this when you deploy the frontend**) |
| `TRUST_PROXY` | no | false | `true` behind a reverse proxy so rate limiting sees real client IPs |
| `LOG_LEVEL` | no | info | `silent` ... `trace` |
| `NODE_ENV` | no | development | `development` = pretty logs + dev OTP logging + localhost CORS origins. **Always set `production` when deploying** (a warning is printed if unset) |
| `ALLOW_FIXED_OTP` | no | on outside production | fixed OTPs; in production only with an explicit `true` |
| `DOCS_ENABLED` | no | on outside production | Swagger UI at `/docs` |
| `PUBLIC_URL` | no | `http://localhost:PORT` | base URL shown in the docs |
| `AUTH_MAX_FAILED_ATTEMPTS` / `AUTH_LOCK_MINUTES` | no | 5 / 15 | account lockout policy |

A missing or malformed variable stops startup with a readable list of every problem. Valid but
risky settings (no DB TLS, no proxy trust, empty CORS list in production, ...) print a warning.

## 11. Testing strategy

`npm test` (Node's built-in runner, no extra dependency). About 65 tests, a few seconds, no database.
`npm run check` = lint + format check + tests (this is what CI runs):

- The real app is built with `buildApp({ config, pg: fakePg })`.
- `test/helpers/fake-pg.js` is a small in-memory database that understands the SQL the repositories
  send and **throws on unknown SQL** (a new query forces you to teach the fake, tests never pass
  silently on SQL nobody checked).
- Requests go through `app.inject()` (no network, no port).
- Covered: validation, auth hooks, RBAC, suspension, refresh rotation + reuse detection, rate limit,
  CORS allow-list, helmet header, error handler (no leaks), Swagger output, config validation.

Not covered (honest list): real Postgres behavior (transactions, `JSON_AGG`): verify with an
integration test against a real database (Testcontainers or a Neon branch).

## 12. How to add a feature (example: `bookings`)

1. `src/modules/bookings/bookings.schemas.js`: Zod request + response schemas.
2. `bookings.repository.js`: `createBookingRepository(pg)` with the SQL.
3. `bookings.service.js`: `createBookingService({ bookingRepository, ... })` with the rules.
4. `bookings.controller.js`: `createBookingController(service)`.
5. `bookings.routes.js`: URLs, schemas, `onRequest: [fastify.authenticate, ...]`.
6. `bookings/index.js`: composition root (wire 2-5).
7. `modules/index.js`: one line, `fastify.register(require('./bookings'), { prefix: '/api/bookings' })`.
8. Add SQL migration, add tests with the fake pg (teach it the new SQL).

## 13. Express -> Fastify migration notes (what changed for API consumers)

| Area | Change |
|---|---|
| Invalid `:id` (property / user) | Now `400 { message: 'Validation failed', errors: [{ field: 'id', ... }] }` (was a custom one-line message) |
| `GET /api/properties` | New optional `?limit=1..100&offset=0` (default 20 / 0) |
| 5xx errors | Always `{ message: 'Internal server error' }` (details only in the server log) |
| Unknown route | JSON 404 instead of Express's HTML page |
| CORS | Only origins in `CLIENT_URL` (+ `localhost:5173`/`3000` in development). Was: any origin |
| Tokens | Signing keys changed and refresh tokens are now hashed in the DB: **everyone has to log in again once** |
| Responses | Fields that are not in the response schema are dropped |
| Removed | the `/testBody` debug route |
| Added | `helmet` security headers, `/docs` Swagger UI |

## 14. Known gaps and accepted trade-offs

Closed since the first version: fixed OTPs now fail closed in production, per-account lockout,
single-use OTP tickets, public property details no longer leak host contact data or inactive
listings, versioned migrations, ESLint/Prettier with layering rules, CI, `/docs` off in production.

Still open (see `docs/architecture/DECISIONS.md` for the reasoning and the planned fix):

- **No real OTP delivery yet.** Production OTP login is disabled until an SMS provider is added.
- Rate-limit counters live in memory (one instance, reset on restart). Use Redis for several instances.
- User enumeration: `/otp/request` answers 404 for an unknown mobile and `/register` 409 for an
  existing one. Kept because the frontend relies on these responses.
- Refresh-token reuse detection revokes every session. The web app serialises refresh across tabs
  (Web Locks); another client refreshing twice at once would still be logged out.
- A 4-digit MPIN is weak against an offline attack if the database leaks (bcrypt only slows it).
- Plain JavaScript: no compile-time types (Zod covers the edges; JSDoc/TypeScript would add more).
- No Dockerfile and no real-database integration tests (the migration SQL and the SQL in the
  repositories are only exercised against the fake database).
