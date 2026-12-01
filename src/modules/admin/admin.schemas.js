const { z } = require('zod');
const { userSchema } = require('../../validators/common.validation');

const idMessage = 'Invalid user ID. It must be a positive integer';

// :id arrives as a string in the URL; z.coerce turns it into a number before the handler runs.
const userIdParams = z.object({
  id: z.coerce
    .number({ error: idMessage })
    .int(idMessage)
    .positive(idMessage),
});

const suspendUserBody = z
  .object({
    is_suspended: z.boolean({ error: 'is_suspended must be a boolean' }),
  })
  .strict();

const suspendUserResponse = z.object({
  message: z.string(),
  user: userSchema,
});

module.exports = { userIdParams, suspendUserBody, suspendUserResponse };
