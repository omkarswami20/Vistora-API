# Vistora API

Property rental backend built with **Fastify 5**, plain JavaScript and **PostgreSQL** (raw
parameterized SQL, no ORM). Migrated from Express; the Express version is in the git history.

## Quick start

```bash
npm install
cp .env.example .env   # fill in the values (see below)
npm run migrate        # apply pending SQL migrations (src/db/migrations), safe to re-run
npm run seed           # demo admin / host / guest accounts (refuses to run in production)
npm run dev            # auto-reload, pretty logs
npm run check          # lint + format check + unit tests (no database needed)
npm run test:integration   # real Postgres, needs TEST_DATABASE_URL (see below)
```

Integration tests use a throwaway Postgres. Each run creates its own schema and drops it afterwards.

```bash
docker run -d --name vistora-test-pg -e POSTGRES_PASSWORD=localtest -e POSTGRES_DB=vistora_test \
  -p 127.0.0.1:55432:5432 postgres:17-alpine
TEST_DATABASE_URL=postgres://postgres:localtest@127.0.0.1:55432/vistora_test npm run test:integration
```

- API: `http://localhost:5000`
- **Swagger UI: `http://localhost:5000/docs`** (raw spec: `/docs/json`)
- Demo logins (development only): guest `9000000002`, host `9000000001`, admin `9000000000`.
  Fixed OTPs: guest `123456`, host `123456`, admin `123456`. MPIN `1234`. See `npm run seed`.

## API overview

Full request/response schemas are in Swagger UI (`/docs`, development).

| Method and path | Access | Purpose |
|---|---|---|
| `GET /health`, `/health/database` | public | Liveness and database check |
| `GET /api/auth/login-options` | public | Whether the login screen shows the demo notice |
| `POST /api/auth/register` | public | Create a user account (books and property owners) |
| `POST /api/auth/otp/request`, `/otp/verify` | public, rate limited | Login step 1. ADMIN gets tokens here; others get a 2-minute single-use `otpTicket` |
| `POST /api/auth/mpin/set`, `/mpin/verify` | public (needs ticket) | Login step 2: set or enter the 4-digit MPIN; returns an access token, sets the refresh cookie |
| `POST /api/auth/refresh` | refresh cookie | Rotate the refresh token (each works once) |
| `POST /api/auth/mpin/unlock` | logged in | Unlock the app screen with the MPIN |
| `POST /api/auth/logout`, `/logout-all` | token / logged in | Revoke one or all sessions |
| `GET /api/properties` | public | Browse active properties (paginated) |
| `GET /api/properties/:id` | public | Property details (property owner name only, no contact data) |
| `POST /api/properties` | user | List a property with images and amenities |
| `GET /api/properties/my-properties` | user | The property owner's own listings |
| `PATCH`, `DELETE /api/properties/:id` | user (owner) | Edit or delete a listing |
| `GET /api/auth/me` | logged in | The signed-in user |
| `POST /api/properties/photos`, `GET /photos/:id` | user / public | Upload and serve listing photos |
| `POST /api/properties/generate-description` | user | AI draft of a description |
| `POST`, `GET /api/bookings` | user | Request a stay; list trips or requests |
| `PATCH /api/bookings/:id` | user | Confirm, reject or cancel |
| `GET /api/bookings/:id`, `/:id/messages` | user | Trip page: arrival guide, payment, review, chat |
| `PUT /api/bookings/guides/:propertyId` | user (owner) | Write the arrival guide |
| `POST /api/bookings/:id/pay`, `/review`, `/review/reply` | user | Pretend payment, review, property owner reply |
| `GET /api/admin/stats`, `/users`, `/properties`, `/audit` | ADMIN | Overview, lists and audit log |
| `PATCH /api/admin/users/:id/suspend`, `POST /users/:id/reset-mpin` | ADMIN | Suspend or restore; clear an MPIN |
| `PATCH /api/admin/properties/:id/visibility` | ADMIN | Hide or restore a listing |

## Security at a glance

- Access tokens last 15 minutes, refresh tokens 7 days. Refresh tokens are stored hashed, rotate on
  every use, and a replayed one revokes all sessions of that user.
- The refresh token exists only in an HttpOnly cookie; the routes that use it refuse requests from
  other origins (CSRF).
- Wrong OTP/MPIN attempts lock the account (default 5 failures, 15 minutes), on top of the per-IP rate limit.
- OTP tickets are single use. MPINs are bcrypt-hashed. Suspension takes effect on the next request.
- CORS is an allow-list (`CLIENT_URL`), Helmet headers are on, all SQL is parameterised, and 5xx
  errors never leak details.
- Fixed OTPs, `/docs` and demo seeding are development-only by default (fail closed in production).
- Dependency audit and lint run in CI.

## Environment

Declared and validated in `src/config/env.js`. The app refuses to start (with a clear list) if
something required is missing. See `.env.example` for every variable.
Required: `DB_HOST DB_NAME DB_USER DB_PASSWORD JWT_SECRET`.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | development | **Set `production` when deploying.** Changes logging, CORS, OTP, docs defaults |
| `CLIENT_URL` | | CORS allow-list, comma separated. Required for a deployed frontend |
| `DB_SSL` | false | `true` for Neon / Aiven / most hosted Postgres |
| `COOKIE_SAMESITE` | strict | Refresh cookie. `none` only if the frontend is on an unrelated domain |
| `TRUST_PROXY` | false | `true` behind a load balancer, so rate limiting sees real client IPs |
| `ALLOW_FIXED_OTP` | on outside production | Fixed OTPs. In production OTP login is **disabled** unless `true` |
| `DEMO_MODE` | false | Login screen shows a demo notice with the fixed OTP (needs fixed OTPs on) |
| `DOCS_ENABLED` | on outside production | Swagger UI at `/docs` |
| `AUTH_MAX_FAILED_ATTEMPTS`, `AUTH_LOCK_MINUTES` | 5, 15 | Account lockout policy |

Risky-but-valid settings print a warning at startup.

## Deploying

Step-by-step for a free demo (Neon, Render, Vercel): [`docs/deploy.md`](docs/deploy.md). In general:

1. `NODE_ENV=production`, `DB_SSL=true`, `TRUST_PROXY=true` (if behind a proxy), `CLIENT_URL=https://your-frontend`, a long random `JWT_SECRET`.
2. `npm run migrate` (as a release step, before starting the new version).
3. Do **not** run `npm run seed`.
4. OTP login stays disabled until a real OTP provider is added (`src/modules/auth/otp`). Setting
   `ALLOW_FIXED_OTP=true` re-enables the public fixed codes: only for a throwaway demo.

## Project layout

```
src/
  app.js            buildApp({ config, pg }) factory (does not listen)
  server.js         config -> build -> DB check -> listen -> graceful shutdown
  config/           env.js (validated settings), db.js (pg pool factory)
  plugins/          infrastructure: error handler, CORS/helmet/rate limit, db, auth, swagger
  modules/          features, each a plugin: routes + controller + service + repository + schemas
    index.js        registers health, auth, properties, admin
  utils/ validators/
  db/               migrate.js + migrations/*.sql (versioned), seed.js
test/               node:test suite (fake pg, app.inject)
docs/               architecture/, frontend/, testing/, interview/, product/
```

How the layers connect (dependency injection):
`fastify.pg -> repository -> service -> controller -> routes`, wired in each module's `index.js`.

## Documentation

| Doc | What it is |
|---|---|
| [`docs/modules/`](docs/modules/README.md) | One page per module: endpoints, data, rules, known gaps |
| [`docs/interview/`](docs/interview/README.md) | Interview notes, module by module |
| [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) | Folder map, layers, request lifecycle, auth design, DB notes, how to add a feature, known gaps |
| [`docs/architecture/DECISIONS.md`](docs/architecture/DECISIONS.md) | Why things are built this way, accepted trade-offs, roadmap |
| [`docs/interview/FASTIFY_INTERVIEW_GUIDE.md`](docs/interview/FASTIFY_INTERVIEW_GUIDE.md) | 45 interview Q&A tied to this code, a 2-minute pitch, whiteboard drills, study plan |
| `docs/product/prd.md`, `docs/frontend/frontendauth.md`, ... | Product requirements and the auth flow (written for the Express version: the flow is still valid, code snippets are not) |

## Notes

- Zod is the single schema language: it validates requests, serializes responses (undeclared fields
  never leave the server) and generates the Swagger docs.
- 5xx responses return a generic `Internal server error` (details go to the server log only).
- The OTPs are fixed development values (`src/modules/auth/otp/fixed.provider.js`), disabled in
  production. Add a real SMS/OTP provider next to it before a real launch.
- Layering (routes -> controller -> service -> repository, no cross-module imports) is enforced by
  ESLint. Decisions and trade-offs: [`docs/architecture/DECISIONS.md`](docs/architecture/DECISIONS.md).
- Optional: `git config blame.ignoreRevsFile .git-blame-ignore-revs` hides the formatting commit from blame.
