const { z } = require('zod');

// Converts a Zod schema into the JSON Schema that @fastify/swagger shows in /docs.
// Used for documentation only - Zod itself still validates (see plugins/validate.js),
// so the schemas in the docs and the real validation always come from the same source.
function docBody(zodSchema) {
  const { $schema, ...jsonSchema } = z.toJSONSchema(zodSchema, {
    io: 'input',
    unrepresentable: 'any',
  });
  return jsonSchema;
}

module.exports = { docBody };
