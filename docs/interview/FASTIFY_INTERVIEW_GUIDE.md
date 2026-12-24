# Fastify + PostgreSQL Interview Guide (built around the Vistora API)

How to use this: read section 1 aloud until it is natural, then work through the Q&A. Every answer
points at **real code in this repo**, so you can say "let me show you" instead of reciting theory.
Architecture details: [`ARCHITECTURE.md`](../architecture/ARCHITECTURE.md).

---

## 1. Your 2-minute pitch (memorize the shape, not the words)

> "Vistora is a property-rental backend I built with **Fastify and PostgreSQL**, in plain JavaScript.
> It has passwordless login with **OTP then a 4-digit MPIN**, short-lived access tokens plus
> **rotating refresh tokens**, role-based access for guests, hosts and admins, and a properties
> module where a listing, its images and amenities are saved in **one database transaction**.
>
> I first built it on Express, then **migrated it to Fastify** to learn the framework properly. The
> layers are routes, controller, service and repository, wired together by **dependency injection**
> from `fastify.pg`, so I can run the whole API against a fake database: I have 37 tests that run in
> about a second with no database.
>
> Validation, response serialization and the Swagger docs all come from the **same Zod schemas**.
> On the security side I use hashed single-use refresh tokens with reuse detection, separate signing
> keys per token type, a CORS allow-list, helmet and rate limiting."

**Be honest about production.** Say it before they ask:

> "At work I mostly build the React and React Native side of a live fintech platform. This backend is
> a personal project, but I built it to production standards: validated config, graceful shutdown,
> structured logs, tests, and a written list of what is still missing (SMS provider, Redis rate
> limiting, CI, migrations tooling). I would rather show you what I know is missing than pretend."

That answer is stronger than overselling. Interviewers test depth with follow-ups, and an honest
"I haven't done X in production, here is how I would" survives them.

---

## 2. Fastify core concepts

### Q1. Why Fastify instead of Express?
- **Speed from design, not tricks**: a fast radix-tree router (`find-my-way`), and responses are
  serialized with a compiled function from the response schema (`fast-json-stringify`) instead of
  generic `JSON.stringify`.
- **Schema first**: validation, serialization and docs come from one schema.
- **Plugin system with encapsulation**: features are isolated; shared infrastructure is explicit.
- **Async/await native**: a thrown error or rejected promise reaches the error handler. In Express 4
  you needed `try/catch` + `next(err)` in every handler.
- **Built-in pino logger**, lifecycle hooks, `inject()` for testing without a network.
- Honest caveat: in a database-bound API the framework is not the bottleneck, so the win is mostly
  structure and safety, not raw requests/second.

### Q2. What is a plugin?
An async function `(fastify, opts)` registered with `fastify.register()`. In this repo every module
is a plugin (`modules/auth/index.js`) and so is each piece of infrastructure (`plugins/db.js`).
`register()` creates a **child context**.

### Q3. What is encapsulation, and what does `fastify-plugin` (fp) do?
Each `register()` makes a child scope. Hooks, decorators and error handlers added inside a child are
**invisible to the parent and to sibling plugins**. `fp(plugin)` opts a plugin *out* of that so its
decorators apply to the parent too.
- In this repo: `plugins/db.js` and `plugins/auth.js` use `fp` because `fastify.pg` and
  `fastify.authenticate` must be visible to every module.
- Feature modules do **not** use `fp`: a hook inside `auth` must not affect `admin`.
- Trap answer: "fp makes the plugin global". More exactly, it removes the encapsulation boundary.

### Q4. Walk me through the request lifecycle.
`Routing -> onRequest -> preParsing -> (body parsing) -> preValidation -> Validation -> preHandler
-> Handler -> preSerialization -> onSend -> Response -> onResponse`. Errors go to `onError` and the
error handler at any step.
- **Here:** authentication and the role check are `onRequest` hooks, so unauthenticated callers are
  rejected before the body is even parsed or validated. A test proves it: a GUEST sending an
  invalid body to a HOST route gets **403, not 400**.

### Q5. Hooks vs Express middleware?
Hooks run at defined lifecycle points and are **scoped by encapsulation**; Express middleware is a
linear chain where order of `app.use` is everything. Route-level hooks
(`onRequest: [authenticate, requireRole(['HOST'])]`) replace "middleware array per route".

### Q6. What are decorators and why `decorateRequest('user', null)`?
`fastify.decorate('pg', pool)` adds a property to the instance; `decorateRequest` / `decorateReply`
add one to every request / reply. Declaring `request.user` up front (with `null`) keeps objects the
same shape, which the V8 engine optimizes for. Gotcha: never decorate with a mutable object
(`{}` / `[]`), it would be **shared across requests**. That is why per-request values start as `null`.

### Q7. What does a handler return?
Either `return value` (async handler) **or** `reply.send(value)`, never both. For a custom status:
`return reply.code(201).send(body)`. Throwing an error goes to the error handler. Common bug: calling
`reply.send()` and then also returning a value, or forgetting `return reply` in an async handler.

### Q8. How does error handling work here?
One `setErrorHandler` in `plugins/error-handler.js`:
1. Zod validation error -> `400 { message: 'Validation failed', errors: [{ field, message }] }`
2. Postgres `23505` (unique violation) -> `409`
3. 5xx -> logged, client only sees `Internal server error` (no leaked internals)
4. everything else (`AppError`, rate limit, bad JSON) -> its own status and message

Services throw `new AppError('...', 404)`. Controllers have **no try/catch**.

### Q9. Validation and serialization: how and why?
- Request: `schema: { body, params, querystring }` with Zod schemas through
  `fastify-type-provider-zod`. `z.coerce.number()` turns the `:id` string into a number before the
  handler runs.
- Response: `schema: { response: { 200: ... } }`. The serializer **drops any field that is not
  declared**: even if a query accidentally returned `mpin_hash`, it can't leave the server. It also
  documents the response in Swagger.
- Fastify's default validator is Ajv with JSON Schema; I swapped in Zod so there is **one** schema
  language for validation, serialization and docs.

### Q10. How do you test a Fastify app?
`buildApp({ config, pg: fakePool })` returns an app without listening, then `app.inject({ method,
url, payload, headers })` (powered by `light-my-request`) sends a request in-process. No port,
no network, no flaky timing. Because `pg` is injected, the **real routes, hooks, validation and error
handler run on a fake database** (`test/helpers/fake-pg.js`).

### Q11. How does logging work?
Fastify has `pino` built in (JSON logs, fast). Each request gets a child logger with a `reqId`. I
turned off the default two-lines-per-request logging (`logController: new Fastify.LogController({
disableRequestLogging: true })`) and log one line in an `onResponse` hook:
`GET /api/properties 200 12ms`, with level by status (`warn` for 4xx, `error` for 5xx). Pretty
logs only in development; JSON in production (log aggregators parse JSON).

### Q12. Graceful shutdown?
On `SIGINT`/`SIGTERM`: `app.close()` stops accepting connections, waits for in-flight requests, and
runs `onClose` hooks in reverse order. `plugins/db.js` closes the pg pool there. Without it, a
deploy can cut requests in half and leak DB connections.

### Q13. What is `trustProxy`?
Behind a reverse proxy / load balancer, the socket IP is the proxy's. `TRUST_PROXY=true` makes
Fastify use `X-Forwarded-For`, so **rate limiting counts real clients** instead of throttling
everyone as one IP.

### Q14. Express -> Fastify cheat table (you migrated, so know this cold)

| Express | Fastify (this repo) |
|---|---|
| `express.Router()` + `app.use('/x', router)` | a plugin + `register(plugin, { prefix: '/x' })` |
| `app.use(cors())`, `cookieParser()`, `rateLimit()` | `@fastify/cors`, `@fastify/cookie`, `@fastify/rate-limit` |
| `validate(schema)` middleware | schema on the route (validated before the handler) |
| `authMiddleware` per route | `onRequest: [fastify.authenticate]` |
| `req.user = ...` | `fastify.decorateRequest('user', null)`, then `request.user = ...` |
| `try { } catch(e) { next(e) }` in every controller | none: async errors reach `setErrorHandler` |
| `res.status(201).json(x)` | `reply.code(201).send(x)` or just `return x` |
| `console.log` | `request.log.info(...)` (pino) |
| `module.exports = pool` singleton | `fastify.decorate('pg', pool)` + dependency injection |
| `app.listen()` in the same file | `buildApp()` factory + separate `server.js` (testable) |

### Q15. "Where would Fastify v5 differ from v4?" (only claim what you know)
Requires Node 20+; route schemas must be full JSON Schema objects (the shorthand was removed);
the logger option for a custom instance is `loggerInstance`; and request logging is customized
through `logController` (this repo uses it, the older top-level `disableRequestLogging` option is
deprecated). If asked for more, say: "I learned v5 directly and haven't migrated a v4 app."

---

## 3. PostgreSQL (all tied to real queries in `src/modules/*/*.repository.js`)

### Q16. How do you prevent SQL injection?
**Parameterized queries**: `pg.query('SELECT ... WHERE mobile = $1', [mobile])`. The text and the
values are sent separately, so a value can never become SQL. Limits: you cannot parameterize
identifiers (table/column names); for dynamic ones use an allow-list. Validation (Zod) is a second
layer, not the defense.

### Q17. Explain the transaction in `createPropertyWithDetails`.
Three inserts (property, images, amenities) must succeed or fail together. A transaction needs **one
dedicated connection**, so I use `pool.connect()`, run `BEGIN`, the inserts, `COMMIT`; on any error
`ROLLBACK`; and `client.release()` in `finally` so the connection returns to the pool even on failure.
Calling `pool.query()` for each step would use different connections, and a transaction would not
span them. **ACID**: Atomicity (all or nothing), Consistency (constraints hold), Isolation
(concurrent transactions don't see half-done work), Durability (committed data survives a crash).

### Q18. What is `JSON_AGG(...) FILTER` and why `DISTINCT`?
It returns a property with its images and amenities **in one query** as JSON arrays instead of N+1
queries. `FILTER (WHERE pi.id IS NOT NULL)` avoids `[{id: null}]` when there are no images.
`DISTINCT` is needed in `findPropertyById` because joining images **and** amenities multiplies rows
(3 images x 4 amenities = 12 rows) before aggregation. The host's own list only joins images, so no
fan-out and no `DISTINCT`.

### Q19. What is the N+1 problem?
1 query for the list + 1 query per item for its children. Fix: one query with a join and aggregation
(as above), or a second query using `WHERE id = ANY($1)`. Symptom: latency grows with list size.

### Q20. `DELETE ... RETURNING` as a concurrency tool (your best story)
Refresh-token rotation: the naive way is `SELECT` the token, then `DELETE`, then `INSERT` a new one.
Two parallel requests with the same token can both pass the `SELECT` (a race). I use
`DELETE FROM refresh_tokens WHERE token = $1 AND expires_at > NOW() RETURNING user_id`: the database
removes the row **atomically** and tells me whether *I* removed it. Only one caller gets a row. The
other is treated as a replay.

### Q21. Connection pooling, and the Neon `-pooler` host
Opening a Postgres connection is expensive, so `pg.Pool` keeps `max` (default 10 here, configurable
with `DB_POOL_MAX`) connections and lends them. Postgres has a connection limit, so **N app
instances x pool max** must stay under it. Neon's `-pooler` endpoint is PgBouncer in **transaction
mode**: fine for normal queries and `BEGIN...COMMIT` on one client, but session features
(`SET`, advisory locks, `LISTEN`, named prepared statements) don't work. For migrations or those
features use the direct (non-pooler) host.

### Q22. Indexes: what do you have and why?
Unique constraints on `users.mobile` and `users.email` create indexes (login lookups).
`idx_refresh_tokens_token` (lookup by hash on every refresh) and `idx_refresh_tokens_user_id`
(revoking a user's sessions). `idx_properties_location`, `idx_properties_host_id`.
Trade-offs: indexes speed reads and slow writes and use space. Verify with `EXPLAIN ANALYZE`
(look for `Seq Scan` on big tables vs `Index Scan`). Composite index order matters: put the
equality column first.

### Q23. Why is `price_per_night` a string in JS?
`NUMERIC` (exact decimals) is returned as a **string** by the `pg` driver so no precision is lost
(JavaScript floats can't represent 0.1 + 0.2 exactly). Never use `FLOAT` for money. The response
schema declares it a string on purpose.

### Q24. `LIMIT/OFFSET` pagination: downsides?
`OFFSET 10000` still scans and discards 10000 rows (slow at depth), and results shift if rows are
inserted while paging. Better for large data: **keyset pagination**
(`WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT 20`). Here the list is
small and capped at 100 per request, so offset is a reasonable simple choice. Say that.

### Q25. Isolation levels and deadlocks
Postgres default is `READ COMMITTED` (each statement sees data committed before it started).
`REPEATABLE READ` gives a stable snapshot; `SERIALIZABLE` also detects anomalies and may abort a
transaction you must retry. A **deadlock** is two transactions each holding a lock the other needs;
Postgres detects it and aborts one. Prevent by locking rows in a consistent order and keeping
transactions short. For bookings (a planned feature): `SELECT ... FOR UPDATE` on the property's
availability rows, or a unique/exclusion constraint so the **database** rejects double booking.

### Q26. What is `ON CONFLICT DO NOTHING` / `UNNEST`?
`UNNEST($2::int[])` turns an array parameter into rows, so one statement inserts many rows (one
round trip). `ON CONFLICT (property_id, amenity_id) DO NOTHING` makes the insert **idempotent**: a
duplicate amenity id doesn't raise an error.

### Q27. Why not `SELECT *`?
Repositories list columns explicitly (`USER_COLUMNS`). `SELECT *` breaks silently when a column is
added (and could leak a new sensitive one). Combined with the response schema, data leaves only
if it is deliberately declared.

### Q28. How do you handle a unique violation race (two people register the same email)?
The service checks first (friendly 409), but two requests can pass the check simultaneously. The
**unique constraint** is the real guarantee: Postgres raises error code `23505`, and the global
error handler maps it to `409`. Always back application checks with database constraints.

### Q29. Migrations: honest answer
Today: two idempotent scripts (`CREATE TABLE IF NOT EXISTS`), run in order with `npm run migrate`.
No version history, no rollbacks, and changes to existing tables aren't expressible. Next step: a
migration tool (node-pg-migrate, Drizzle Kit, Flyway) with a `schema_migrations` table, and
backward-compatible changes (add nullable column -> backfill -> add constraint) so deploys don't
need downtime.

---

## 4. Security (most "senior-sounding" answers live here)

### Q30. Walk me through your auth design.
Passwordless: OTP proves phone ownership, then a 4-digit MPIN (bcrypt-hashed) logs in. After OTP,
GUEST/HOST get a **2-minute signed `otpTicket`** that the MPIN step requires. Then a **15-minute
access JWT** and a **7-day refresh token**. ADMIN logs in with OTP only and cannot self-register.

### Q31. Why refresh-token rotation, and what is reuse detection?
Access tokens are short-lived so a stolen one expires fast; the refresh token renews them. Rotation
means **each refresh token works once**: using it issues a new pair. If a token that is correctly
signed but **no longer in the database** is presented, it is a replay (possibly stolen), so I
**revoke all sessions** of that user. A test covers it.

### Q32. Why store refresh tokens hashed? Why SHA-256, not bcrypt?
If the database leaks, plain tokens are instantly usable. A hash isn't. For passwords you need a slow
hash because humans pick low-entropy secrets. A refresh token is a **long random value**, so SHA-256
is enough, and it has to be fast and deterministic because I **look the token up by its hash**
(bcrypt's random salt makes lookup impossible). MPIN is the opposite case (4 digits): bcrypt.

### Q33. Why three signing keys from one secret?
`key = HMAC(JWT_SECRET, 'access' | 'refresh' | 'otp-ticket')` (`utils/tokens.js`). A token signed for
one purpose can **never verify as another**, so an OTP ticket can't be used as an access token even
if someone crafts matching claims. No extra env variables to manage.

### Q34. Why check the database on every request if JWTs are stateless?
Trade-off by choice: **instant suspension**. A pure-stateless JWT stays valid until it expires (up to
15 min). One indexed lookup per request buys immediate revocation. At large scale: cache the
"suspended" flag, or keep tokens very short.

### Q35. Where should the frontend store tokens?
`localStorage` is readable by any injected script (XSS). An `HttpOnly` cookie can't be read by
JavaScript but needs CSRF protection (`SameSite`, CSRF token). A common pattern: access token in
memory, refresh token in an `HttpOnly` cookie. This API accepts the refresh token from the body **or**
a cookie, so both are possible.

### Q36. What is CORS, and what is it NOT?
A **browser** rule: a page on origin A may read responses from origin B only if B allows it. It is
**not** authentication and does not stop curl/Postman/servers. This repo uses an **allow-list**
(`CLIENT_URL`). The earlier version reflected any origin with credentials enabled, which defeats the
purpose; I fixed that and wrote a test (an evil origin gets no CORS headers).

### Q37. What does helmet do? Why is CSP off?
Sets protective headers (`X-Content-Type-Options: nosniff`, `Strict-Transport-Security`,
`X-Frame-Options`, ...). Content-Security-Policy is disabled because this is a JSON API and Swagger
UI needs inline scripts. Be ready to say "if this served HTML I would configure CSP."

### Q38. Rate limiting: limits of your approach?
5 requests/minute/IP on OTP and MPIN routes. In-memory counters are lost on restart and **not shared
across instances**; use Redis for several instances. Per-IP limits can be bypassed by rotating IPs and
punish shared IPs (offices): add per-account limits/lockout. A 4-digit MPIN has only 10,000
possibilities, so the OTP ticket requirement plus rate limiting are the real protection.

### Q39. What's wrong with a fixed OTP?
Everything, in production: it exists only so the flow is testable without an SMS provider.
It is gated: logged only when `NODE_ENV !== 'production'`. The real fix is an SMS/OTP provider, random
6-digit codes stored hashed with an expiry and attempt counter. Say this proactively.

---

## 5. Architecture and design

### Q40. Why controller / service / repository? Isn't that over-engineering?
At this size you could write everything in the route. The split pays off when: services are tested
without HTTP, repositories are the only place SQL lives, and a framework change (Express -> Fastify)
touched only routes/controllers/plugins. Honest nuance: for a tiny CRUD app, a thin service layer
that only forwards calls is ceremony. I keep it because the auth and property rules are real logic.

### Q41. What is dependency injection and how do you do it without a framework?
Pass dependencies in instead of importing globals. Each layer is a **factory function**
(`createAuthService({ authRepository, tokens, config, logger })`). The module's `index.js` builds
them from `fastify.pg`. Benefits: testability (inject a fake pool), no hidden globals, no import-time
side effects (`config/db.js` exports `createPool`, it does not connect on import).

### Q42. Why `buildApp()` instead of creating the app at the top of a file?
So tests (and scripts) can create an isolated app with a fake database, no port, and different
config. `server.js` is a thin launcher: load config -> build -> check DB -> listen -> shutdown hooks.

### Q43. Why validate environment variables at startup?
**Fail fast.** A missing `JWT_SECRET` should stop the deploy immediately with a clear message
(`config/env.js`, Zod), not cause a confusing 500 at the first login.

### Q44. How would you add a bookings feature?
Section 12 of `ARCHITECTURE.md`: schemas -> repository -> service -> controller -> routes -> module
`index.js` -> one line in `modules/index.js` -> migration -> tests. Concurrency: prevent double
booking **in the database** (an exclusion constraint on a date range, or `SELECT ... FOR UPDATE`),
not only in application code.

### Q45. How would you scale this?
Stateless app: run N instances behind a load balancer (needs `TRUST_PROXY`, Redis rate limiting,
refresh tokens already in the DB). Watch connections: instances x `DB_POOL_MAX` <= Postgres limit
(PgBouncer / Neon pooler helps). Add indexes from `EXPLAIN ANALYZE`, caching for the public list,
read replicas if reads dominate, and metrics/tracing (OpenTelemetry) to find the real bottleneck
before optimizing.

---

## 6. Whiteboard / live-coding drills (practice these from memory)

1. **A minimal plugin with a decorator**
   ```js
   const fp = require('fastify-plugin');
   module.exports = fp(async (fastify) => {
     fastify.decorate('greet', (name) => `hello ${name}`);
   });
   // app.register(plugin); app.get('/', async (req) => ({ msg: app.greet('omkar') }));
   ```
2. **A route with a Zod body, auth hook and a response schema** (copy the shape from
   `modules/properties/property.routes.js`).
3. **An `onRequest` auth hook**: read `Authorization`, verify a JWT, set `request.user`, throw 401.
4. **A transaction with `pool.connect()`**: `BEGIN` / `COMMIT` / `ROLLBACK` / `release()` in `finally`.
5. **Atomic single-use token**: write the `DELETE ... RETURNING` query and explain the race it prevents.
6. **Write the SQL**: top 5 properties by number of images; users with no refresh tokens;
   properties with a given amenity (`JOIN` + `GROUP BY` + `HAVING`).
7. **A test with `inject()`**: build the app, send a bad body, assert the 400 shape.

---

## 7. Questions to ask THEM (shows seniority)

- "How do you handle database migrations and rollbacks in production?"
- "What does your observability look like: logs, metrics, tracing, alerting?"
- "How do you test the database layer: real Postgres in CI, or mocks?"
- "What is the on-call and deploy process for a backend engineer here?"

---

## 8. Quick commands

```bash
npm run dev       # start with auto-reload (pretty logs)
npm test          # 37 tests, ~1 second, no database
npm run migrate   # create the tables (users first, then properties)
npm run seed      # demo accounts (see src/db/seed.js output)
# Swagger UI: http://localhost:5000/docs
```

Demo logins (development only): guest `9000000002`, host `9000000001`, admin `9000000000`; the
seed script prints the OTPs and the MPIN.

---

## 9. 30-minute study plan before an interview

| Time | Do |
|---|---|
| 5 min | Say the pitch (section 1) out loud twice |
| 10 min | Read Q3, Q4, Q8, Q9 (plugins, lifecycle, errors, schemas), then sketch the lifecycle from memory |
| 10 min | Read Q17, Q18, Q20, Q21 (transaction, JSON_AGG, atomic DELETE, pooling) |
| 5 min | Read Q31 to Q33 (refresh rotation, hashing, key separation): your best security story |

**If you only remember one thing:** every claim in this guide can be backed by opening a file in
this repository. Open the file, point at the line, explain the *why* and the *trade-off*.
