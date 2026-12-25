const { z } = require('zod');
const { userSchema, isoDate } = require('../../validators/common.validation');

const idMessage = 'Invalid ID. It must be a positive integer';

// :id arrives as a string in the URL; z.coerce turns it into a number before the handler runs.
const userIdParams = z.object({
  id: z.coerce.number({ error: idMessage }).int(idMessage).positive(idMessage),
});

const suspendUserBody = z
  .object({ is_suspended: z.boolean({ error: 'is_suspended must be a boolean' }) })
  .strict();

const visibilityBody = z.object({ hidden: z.boolean() }).strict();

const search = z.string().trim().max(100).optional();
const userQuery = z.object({ q: search, role: z.enum(['GUEST', 'HOST', 'ADMIN']).optional() });
const propertyQuery = z.object({ q: search });

const count = z.number().int();
const responses = {
  message: z.object({ message: z.string() }),
  suspended: z.object({ message: z.string(), user: userSchema }),
  stats: z.object({
    stats: z.object({
      guests: count,
      hosts: count,
      suspended: count,
      listings: count,
      hidden: count,
      pending_bookings: count,
      confirmed_bookings: count,
      booked_value: z.string(),
    }),
  }),
  users: z.object({ users: z.array(userSchema) }),
  properties: z.object({
    properties: z.array(
      z.object({
        id: count,
        title: z.string(),
        location: z.string(),
        price_per_night: z.string(),
        is_active: z.boolean(),
        admin_hidden: z.boolean(),
        host_name: z.string(),
        host_suspended: z.boolean(),
      }),
    ),
  }),
  audit: z.object({
    entries: z.array(
      z.object({
        id: count,
        action: z.string(),
        target: z.string(),
        actor_name: z.string().nullable(),
        created_at: isoDate,
      }),
    ),
  }),
};

module.exports = {
  userIdParams,
  suspendUserBody,
  visibilityBody,
  userQuery,
  propertyQuery,
  responses,
};
