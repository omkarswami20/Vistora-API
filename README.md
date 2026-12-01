# Vistora API

Property rental backend built with **Fastify 5**, plain JavaScript and **PostgreSQL** (raw
parameterized SQL, no ORM). Migrated from Express; the Express version is in the git history.

## Quick start

```bash
npm install
cp .env.example .env   # fill in the values (see below)
npm run migrate        # create users, refresh_tokens, properties, ... tables
npm run seed           # demo admin / host / guest accounts
npm run dev            # auto-reload, pretty logs
npm test               # 37 tests, ~1 second, no database needed
```

- API: `http://localhost:5000`
- **Swagger UI: `http://localhost:5000/docs`** (raw spec: `/docs/json`)
- Demo logins (development only): guest `9000000002`, host `9000000001`, admin `9000000000`.
  OTPs and the MPIN are printed by `npm run seed`.

## Environment

Declared and validated in `src/config/env.js`. The app refuses to start (with a clear list) if
something required is missing. See `.env.example` for every variable.
Required: `DB_HOST DB_NAME DB_USER DB_PASSWORD JWT_SECRET`.
When you deploy the frontend, set `CLIENT_URL` (CORS allow-list).

## Project layout

```
src/
  app.js            buildApp({ config, pg }) factory (does not listen)
  server.js         config -> build -> DB check -> listen -> graceful shutdown
  config/           env.js (validated settings), db.js (pg pool factory)
  plugins/          infrastructure: error handler, CORS/helmet/rate limit, db, auth, swagger
  modules/          features, each a plugin: routes + controller + service + repository + schemas
    index.js        registers health, auth, properties, admin
  utils/ validators/ db/
test/               node:test suite (fake pg, app.inject)
docs/               ARCHITECTURE.md, FASTIFY_INTERVIEW_GUIDE.md, product docs
```

How the layers connect (dependency injection):
`fastify.pg -> repository -> service -> controller -> routes`, wired in each module's `index.js`.

## Documentation

| Doc | What it is |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Folder map, layers, request lifecycle, auth design, DB notes, how to add a feature, known gaps |
| [`docs/FASTIFY_INTERVIEW_GUIDE.md`](docs/FASTIFY_INTERVIEW_GUIDE.md) | 45 interview Q&A tied to this code, a 2-minute pitch, whiteboard drills, study plan |
| `docs/prd.md`, `docs/frontendauth.md`, ... | Product requirements and the auth flow (written for the Express version: the flow is still valid, code snippets are not) |

## Notes

- Zod is the single schema language: it validates requests, serializes responses (undeclared fields
  never leave the server) and generates the Swagger docs.
- 5xx responses return a generic `Internal server error` (details go to the server log only).
- The OTPs are fixed development values (`src/utils/otp.constants.js`). Replace them with a real
  SMS/OTP provider before any real deployment.
