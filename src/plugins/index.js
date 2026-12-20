// Single entry point for every infrastructure plugin.
// Order matters: later plugins depend on earlier ones
// (auth needs the db pool and config, swagger must come before the routes it documents).
async function plugins(fastify, opts) {
  await fastify.register(require('./error-handler'));
  await fastify.register(require('./security'));
  await fastify.register(require('./db'), { pg: opts.pg });
  await fastify.register(require('./auth'));
  // /docs is off in production unless DOCS_ENABLED=true (see config/env.js).
  if (fastify.config.docsEnabled) {
    await fastify.register(require('./swagger'));
  }
}

// fp() so everything above (decorators like fastify.pg / fastify.authenticate, the error
// handler, ...) applies to the whole app instead of staying inside this wrapper plugin.
module.exports = require('fastify-plugin')(plugins, { name: 'infrastructure' });
