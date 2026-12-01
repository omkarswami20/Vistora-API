require('dotenv').config({ quiet: true });

const buildApp = require('./app');
const pool = require('./config/db');
const { printServerBanner } = require('./utils/banner');

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  let app;

  try {
    // Fail fast if the database is unreachable.
    const { rows } = await pool.query('SELECT NOW() AS connected_at');

    app = await buildApp();
    await app.listen({ port: PORT, host: '0.0.0.0' });

    printServerBanner({
      port: PORT,
      connectedAt: rows?.[0]?.connected_at,
      env: process.env.NODE_ENV ?? 'development',
    });
  } catch (err) {
    console.error('❌ Failed to start server.');
    console.error(err?.message ?? err);
    process.exit(1);
  }

  // Graceful shutdown: stop accepting requests, finish in-flight ones, close the pg pool.
  const shutdown = async (signal) => {
    app.log.info(`${signal} received, shutting down`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
