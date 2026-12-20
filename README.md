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
npm run check          # lint + format check + tests, the same as CI (tests need no database)
```

- API: `http://localhost:5000`
- **Swagger UI: `http://localhost:5000/docs`** (raw spec: `/docs/json`)
- Demo logins (development only): guest `9000000002`, host `9000000001`, admin `9000000000`.
  Fixed OTPs: guest `999999`, host `118899`, admin `55555`. MPIN `1234`. See `npm run seed`.

## Environment

Declared and validated in `src/config/env.js`. The app refuses to start (with a clear list) if
something required is missing. See `.env.example` for every variable.
Required: `DB_HOST DB_NAME DB_USER DB_PASSWORD JWT_SECRET`.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | development | **Set `production` when deploying.** Changes logging, CORS, OTP, docs defaults |
| `CLIENT_URL` | | CORS allow-list, comma separated. Required for a deployed frontend |
| `DB_SSL` | false | `true` for Neon / Aiven / most hosted Postgres |
| `TRUST_PROXY` | false | `true` behind a load balancer, so rate limiting sees real client IPs |
| `ALLOW_FIXED_OTP` | on outside production | Fixed OTPs. In production OTP login is **disabled** unless `true` |
| `DOCS_ENABLED` | on outside production | Swagger UI at `/docs` |
| `AUTH_MAX_FAILED_ATTEMPTS`, `AUTH_LOCK_MINUTES` | 5, 15 | Account lockout policy |

Risky-but-valid settings print a warning at startup.

## Deploying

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
docs/               ARCHITECTURE.md, FASTIFY_INTERVIEW_GUIDE.md, product docs
```

How the layers connect (dependency injection):
`fastify.pg -> repository -> service -> controller -> routes`, wired in each module's `index.js`.

## Documentation

| Doc | What it is |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Folder map, layers, request lifecycle, auth design, DB notes, how to add a feature, known gaps |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Why things are built this way, accepted trade-offs, roadmap |
| [`docs/FASTIFY_INTERVIEW_GUIDE.md`](docs/FASTIFY_INTERVIEW_GUIDE.md) | 45 interview Q&A tied to this code, a 2-minute pitch, whiteboard drills, study plan |
| `docs/prd.md`, `docs/frontendauth.md`, ... | Product requirements and the auth flow (written for the Express version: the flow is still valid, code snippets are not) |

## Notes

- Zod is the single schema language: it validates requests, serializes responses (undeclared fields
  never leave the server) and generates the Swagger docs.
- 5xx responses return a generic `Internal server error` (details go to the server log only).
- The OTPs are fixed development values (`src/modules/auth/otp/fixed.provider.js`), disabled in
  production. Add a real SMS/OTP provider next to it before a real launch.
- Layering (routes -> controller -> service -> repository, no cross-module imports) is enforced by
  ESLint. Decisions and trade-offs: [`docs/DECISIONS.md`](docs/DECISIONS.md).
- Optional: `git config blame.ignoreRevsFile .git-blame-ignore-revs` hides the formatting commit from blame.
