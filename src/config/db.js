const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

// Builds a pg connection pool from the validated config.
// This is a factory (not a module-level singleton) so importing the file has no side effects
// and tests can pass in a fake pool instead.
function createPool(config) {
  const certificatePath = path.join(__dirname, 'aiven-ca.pem');

  // Verified TLS by default. Only a custom CA (e.g. Aiven) needs a pem file next to this one.
  const ssl = !config.DB_SSL
    ? false
    : fs.existsSync(certificatePath)
      ? { ca: fs.readFileSync(certificatePath, 'utf8') }
      : { rejectUnauthorized: true };

  const pool = new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    max: config.DB_POOL_MAX,
    ssl,
  });

  // An idle client erroring must not crash the process.
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });

  return pool;
}

module.exports = { createPool };
