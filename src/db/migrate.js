const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
// Any constant works; it only has to be the same for every process that runs migrations.
const ADVISORY_LOCK_KEY = 727001;

// Versioned, forward-only migrations.
//   - Files live in src/db/migrations as NNN_description.sql and run in filename order.
//   - Applied ids are recorded in `schema_migrations`, so every file runs exactly once.
//   - Each file runs in its own transaction: it fully applies or not at all.
//   - Never edit a migration that has been applied anywhere. Add a new file instead.
//   - A Postgres advisory lock stops two deploys from migrating at the same time.
async function runMigrations(pool, { dir = MIGRATIONS_DIR, log = console.log } = {}) {
  const files = fs
    .readdirSync(dir)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();

  const client = await pool.connect();
  const applied = [];

  try {
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);

    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         id TEXT PRIMARY KEY,
         applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
       )`,
    );

    const { rows } = await client.query('SELECT id FROM schema_migrations');
    const done = new Set(rows.map((row) => row.id));

    for (const file of files) {
      const id = file.replace(/\.sql$/, '');
      if (done.has(id)) continue;

      log(`applying ${id}`);
      await client.query('BEGIN');
      try {
        await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [id]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        error.message = `Migration ${id} failed: ${error.message}`;
        throw error;
      }
      applied.push(id);
    }

    log(applied.length ? `done, applied ${applied.length} migration(s)` : 'database is up to date');
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

module.exports = { runMigrations, MIGRATIONS_DIR };

// `npm run migrate`
if (require.main === module) {
  const { loadConfig } = require('../config/env');
  const { createPool } = require('../config/db');

  const pool = createPool(loadConfig());

  runMigrations(pool)
    .then(() => pool.end())
    .catch(async (err) => {
      console.error(err.message);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}
