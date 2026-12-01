const fp = require('fastify-plugin');
const pool = require('../config/db');

// Exposes the same pg pool as `fastify.pg` and closes it on shutdown.
// (Repositories still require config/db directly, so they are unchanged.)
async function dbPlugin(fastify) {
  fastify.decorate('pg', pool);

  fastify.addHook('onClose', async () => {
    await pool.end();
  });
}

// fp() removes encapsulation so `fastify.pg` is visible to every route plugin.
module.exports = fp(dbPlugin, { name: 'db' });
