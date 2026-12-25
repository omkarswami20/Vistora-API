# Vistora API: context for Claude

Fastify 5, plain JavaScript (CommonJS), PostgreSQL (`pg`, raw parameterised SQL), JWT, bcrypt, Zod
(validation + serialization + Swagger). Rebuilt from an Express version; same database, URLs and
response shapes so the existing frontend (`O:\projects\vistora-frontend`) keeps working.

Start with `README.md` (setup, env table, deploy), `docs/architecture/ARCHITECTURE.md` (layers, auth design) and
`docs/architecture/DECISIONS.md` (why, accepted trade-offs, roadmap).

## Branches

`dev` holds all the current work. Branch from it for each change and merge back into it. `master` is
the older release line.

## Commands

```
npm run check     # lint + prettier check + tests: what CI runs. Run before every commit.
npm test          # unit tests, no database (fake pg + app.inject)
npm run test:integration  # real Postgres; needs TEST_DATABASE_URL (see README)
npm run migrate   # apply pending src/db/migrations/*.sql (needs a real DB in .env)
npm run seed      # demo accounts; refuses in production
```

## Rules for changes

- **Never read, print or commit `.env*`** (real credentials). `.env.example` is the template.
- Layering is enforced by ESLint: routes -> controller -> service -> repository. Modules never
  import each other; wiring is dependency injection in each module's `index.js`.
- Schema changes: add a new numbered file in `src/db/migrations/`. Never edit an applied one.
- New SQL needs a matching case in `test/helpers/fake-pg.js` (it throws on unknown SQL on purpose).
- Fail closed: risky features (fixed OTPs, `/docs`, seeding) are off in production unless an env
  var explicitly enables them. New settings go in `src/config/env.js` with a safe default.
- Public endpoints must not return contact details or inactive data. Add a test when touching them.
- Stage files by name, not `git add -A`; `.env*` is never committed.
- Working style the user prefers: talk through a plan before big changes, small logical commits
  (conventional-style messages), show the dependency flow, and **ask before pushing**. Never push or
  change the remote without an explicit OK. Commits end with the `Co-Authored-By` trailer.

## State (2026-12-25)

Done: CORS allow-list, no debug route, fixed OTPs behind a provider that fails closed in
production, per-account lockout, single-use OTP tickets, host contact no longer public, versioned
migrations, `/docs` off in production, startup warnings for risky settings, ESLint + Prettier
(layering rules), CI workflow (`.github/workflows/ci.yml`), clean `npm audit`.

Also done (stacked branches, not merged): search, photo upload, bookings, admin console and audit
log, `GET /me`, one member account (books and hosts), trip page (arrival guide, chat, pretend
payment) and reviews. Tip branch: `feat/reviews`. Frontend: `feat/trips-and-reviews` in
`vistora-frontend`.

Verified: migrations and repository SQL pass against a real Postgres 17 (`test/integration`).

Plan: backend first, one branch per module. Each needs Swagger descriptions, a page in
`docs/modules/` and interview notes in `docs/interview/`. The
order is the roadmap in `docs/architecture/DECISIONS.md`. A module's fixes go on its own branch.

## Housekeeping questions for the user

- `O:\projects\VistoraServer\Vistoro-Api\` is an old untracked copy of the project. Probably delete.
- `@neon/config`, `@neon/env`, `neon.ts`, `.neon`: purpose unknown, left untouched.
- `origin` is `omkarswami20/Vistora-API`; local `master` is ahead of it.
