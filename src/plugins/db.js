const fp = require('fastify-plugin');
const { createPool } = require('../config/db');

// Decorates the app with `fastify.pg` (a pg Pool) and closes it on shutdown.
// Tests can pass `{ pg: fakePool }` to avoid a real database; we then don't own (or close) it.
async function dbPlugin(fastify, opts) {
  const ownsPool = !opts.pg;
  const pg = opts.pg ?? createPool(fastify.config);

  fastify.decorate('pg', pg);

  if (ownsPool) {
    fastify.addHook('onClose', async () => {
      await pg.end();
    });
  }
}

// fp() lifts the plugin out of encapsulation so `fastify.pg` is visible to every module.
module.exports = fp(dbPlugin, { name: 'db' });
