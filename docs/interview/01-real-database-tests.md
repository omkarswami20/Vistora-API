# Interview notes: testing against a real database

## Flow
`test/integration/postgres.itest.js` creates a new schema, builds the real app with a real `pg`
pool, applies the migrations, calls the API through `app.inject()`, then drops the schema.

## Why this design
- Unit tests with a fake database are fast but cannot catch bad SQL, missing constraints or races.
- One schema per run isolates the tests without creating a database each time.
- `app.inject()` runs the full request lifecycle without opening a port.
- CI starts Postgres as a service container, so every pull request checks the SQL.

## Likely questions
**Why not only mock the database?** A mock returns what you told it to. It agrees with wrong SQL.

**How do you stop two requests using one refresh token?** `DELETE ... RETURNING` is atomic, so only
one request gets the row back. The test sends two in parallel and expects one 200 and one 401.

**How are wrong MPIN attempts counted under parallel guessing?** One `UPDATE` does the increment and
the lock decision, so there is no read-then-write gap.

**What makes listing creation all-or-nothing?** `BEGIN`, the inserts, then `COMMIT`, on one
dedicated connection, with `ROLLBACK` on any error. The test forces the last insert to fail.

**Why can two joins duplicate rows?** Images and amenities multiply each other (2 x 2 = 4 rows), so
the details query aggregates with `DISTINCT`.
