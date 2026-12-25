# Interview notes: admin and authorization

## Likely questions

**Authentication vs authorization?** `authenticate` finds out who you are; `requireRole` decides
whether that role may do this.

**Why `onRequest` hooks?** They run before the body is parsed and validated, so an outsider gets 401
or 403 and learns nothing about the schema.

**A JWT is stateless. How is suspension instant?** The user row is read on every request. It costs
one query and buys immediate revocation; a short cache would be the next step under load.

**Why does the admin module build its own auth repository?** Modules get dependencies by injection
in `index.js`. A repository is a stateless factory over the shared pool. It is a known coupling, and
I would move shared user queries to a common place if it grew.

**How is it auditable?** Every admin change writes actor, action and target to `audit_logs`.
