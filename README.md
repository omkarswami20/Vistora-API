# Vistora API

Property rental backend built with **Fastify 5**, plain JavaScript and **PostgreSQL** (raw
parameterized SQL, no ORM). It was migrated from Express; the old version is kept in the git
history of this repository.

## Run

```bash
npm install
cp .env.example .env   # then fill in your values (see below)
npm run migrate        # create users, refresh_tokens, properties, ... tables
npm run seed           # demo admin / host / guest accounts
npm run dev            # node --watch
npm start
```

- API: `http://localhost:$PORT` (default 5000)
- **Swagger UI: `http://localhost:$PORT/docs`**, raw spec at `/docs/json`

## Environment (`.env`, never committed)

```
DB_HOST=
DB_PORT=5432
DB_NAME=
DB_USER=
DB_PASSWORD=
DB_SSL=true
PORT=5000
JWT_SECRET=
```

Optional: `CLIENT_URL`, `LOG_LEVEL`, `NODE_ENV`. Works with any Postgres (Neon, Aiven, local).
No Redis is used.

## Layout

```
src/
  app.js            buildApp() factory: registers plugins + modules (no listen)
  server.js         DB check, listen, banner, graceful shutdown
  plugins/
    db.js           decorates fastify.pg, closes the pool on shutdown
    auth.js         request.user, fastify.authenticate, fastify.requireRole([...])
    error-handler.js  single error + 404 handler
    swagger.js      OpenAPI + Swagger UI
    validate.js     Zod schema -> preHandler hook
  modules/<name>/   routes (a plugin) + controller + service + repository + validation
  config/db.js      pg pool
  db/               migrate_users.js, migrate_properties.js, seed.js
  utils/ validators/
docs/               product requirements and API flow notes
```

## Notes

- Swagger request bodies are generated from the Zod schemas (`utils/zodDocs.js`).
- Zod does the real validation; Fastify's Ajv validator is disabled on purpose so error
  responses keep the `{ message, errors: [{ field, message }] }` shape.
- 5xx responses return a generic `Internal server error` (details go to the log only).
- The OTPs are fixed development values (see `utils/otp.constants.js`). Replace them with a real
  SMS/OTP provider before any real deployment.
