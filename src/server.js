const { loadConfig } = require('./config/env');
const buildApp = require('./app');
const { printServerBanner } = require('./utils/banner');

async function startServer() {
  let app;

  try {
    // Throws a readable error if any environment variable is missing or invalid.
    const config = loadConfig();

    // NODE_ENV defaults to "development" (convenient locally), so a deployment that forgets to
    // set it would run with development behaviour. Say so loudly instead of staying silent.
    if (!process.env.NODE_ENV) {
      console.warn('WARNING: NODE_ENV is not set, assuming "development". Set NODE_ENV=production when deploying.');
    }

    app = await buildApp({ config });
    await app.ready();

    // Fail fast if the database is unreachable.
    const { rows } = await app.pg.query('SELECT NOW() AS connected_at');

    await app.listen({ port: config.PORT, host: '0.0.0.0' });

    printServerBanner({
      port: config.PORT,
      connectedAt: rows[0].connected_at,
      env: config.NODE_ENV,
    });
  } catch (err) {
    console.error('Failed to start server.');
    console.error(err.message);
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
