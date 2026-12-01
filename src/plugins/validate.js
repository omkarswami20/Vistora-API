// Plain helper (not a plugin): turns a Zod schema into a Fastify preHandler hook.
// Same 400 response shape as the old Express validate middleware.
function validate(schema) {
  return async function validateBody(request, reply) {
    const result = schema.safeParse(request.body ?? {});

    if (!result.success) {
      return reply.code(400).send({
        message: 'Validation failed',
        errors: (result.error?.issues ?? []).map((issue) => ({
          field: (issue.path ?? []).join('.'),
          message: issue.message ?? 'Validation error',
        })),
      });
    }

    request.body = result.data;
  };
}

module.exports = validate;
