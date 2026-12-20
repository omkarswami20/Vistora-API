const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runMigrations, MIGRATIONS_DIR } = require('../src/db/migrate');

// A pool that remembers which migration ids are "in the database" and what ran.
function createRecordingPool({ alreadyApplied = [], failOn = null } = {}) {
  const applied = new Set(alreadyApplied);
  const executed = [];
  const statements = [];

  const client = {
    async query(sql, params) {
      const q = sql.replace(/\s+/g, ' ').trim();
      statements.push(q.split(' ').slice(0, 3).join(' '));

      if (/^SELECT id FROM schema_migrations/.test(q)) {
        return { rows: [...applied].map((id) => ({ id })) };
      }
      if (/^INSERT INTO schema_migrations/.test(q)) {
        applied.add(params[0]);
        return { rows: [] };
      }
      if (failOn && q.includes(failOn)) {
        throw new Error('boom');
      }
      if (/^(CREATE|ALTER|--)/.test(q)) executed.push(q);
      return { rows: [] };
    },
    release() {},
  };

  return { pool: { connect: async () => client }, applied, executed, statements };
}

describe('migrations', () => {
  it('ships numbered files in a gap-free order', () => {
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    const numbers = files.map((f) => Number(f.split('_')[0]));
    assert.deepEqual(
      numbers,
      numbers.map((_, i) => i + 1),
    );
  });

  it('applies every pending migration once, in order, and records each', async () => {
    const { pool, applied } = createRecordingPool();
    const result = await runMigrations(pool, { log: () => {} });

    assert.deepEqual(result, ['001_users', '002_properties', '003_auth_hardening']);
    assert.deepEqual([...applied], result);
  });

  it('skips migrations that are already recorded', async () => {
    const { pool } = createRecordingPool({ alreadyApplied: ['001_users', '002_properties'] });
    const result = await runMigrations(pool, { log: () => {} });

    assert.deepEqual(result, ['003_auth_hardening']);
  });

  it('is a no-op when the database is up to date', async () => {
    const { pool } = createRecordingPool({
      alreadyApplied: ['001_users', '002_properties', '003_auth_hardening'],
    });
    assert.deepEqual(await runMigrations(pool, { log: () => {} }), []);
  });

  it('rolls back the whole run and stops at the first failing migration', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(path.join(dir, '001_ok.sql'), 'CREATE TABLE a (id INT);');
    fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE explode (id INT);');
    fs.writeFileSync(path.join(dir, '003_never.sql'), 'CREATE TABLE c (id INT);');

    const { pool, executed, statements } = createRecordingPool({ failOn: 'explode' });

    await assert.rejects(
      runMigrations(pool, { dir, log: () => {} }),
      /Migration 002_bad failed: boom/,
    );
    assert.ok(statements.includes('ROLLBACK'));
    assert.ok(!statements.includes('COMMIT'), 'nothing may be committed after a failure');
    assert.ok(!executed.some((sql) => sql.includes('TABLE c')), '003 must never run');

    fs.rmSync(dir, { recursive: true });
  });

  it('uses a transaction-scoped lock so it works behind PgBouncer', async () => {
    const { pool, statements } = createRecordingPool({
      alreadyApplied: ['001_users', '002_properties', '003_auth_hardening'],
    });
    await runMigrations(pool, { log: () => {} });

    assert.equal(statements[0], 'BEGIN');
    assert.ok(statements.some((s) => s.startsWith('SELECT pg_advisory_xact_lock')));
    assert.ok(!statements.some((s) => s.includes('pg_advisory_lock')));
  });
});
