# Interview notes: platform

**Request lifecycle:** `onRequest` (auth, role, rate limit) -> parse -> Zod validation -> handler ->
response serialization -> `onResponse` log.

## Likely questions

**Why Fastify over Express?** Schema validation and serialization are built in, async errors are
caught, and plugins give encapsulation.

**What is `fastify-plugin` for?** It lifts a decorator such as `fastify.pg` out of its plugin's
scope so other plugins can see it.

**Why is `buildApp` separate from `server.js`?** Tests build the app with a fake or real pool and
call `app.inject()` without opening a port.

**How can Swagger not go stale?** The same Zod schemas validate, serialize and generate the spec, and
a test fails if an endpoint has no description. The written error lists can still drift.

**Why a response schema?** Fields that are not declared are dropped, so `mpin_hash` cannot leak.

**How are errors handled?** One handler. Validation gives 400 with field names, a unique violation
409, and unexpected errors a generic 500 with details only in the log.

**What breaks with two instances?** Rate limit counters are in memory. They need Redis.
