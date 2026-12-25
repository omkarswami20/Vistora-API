const { z } = require('zod');
const { isoDate, calendarDate } = require('../../validators/common.validation');

const createBookingBody = z
  .object({
    property_id: z
      .number()
      .int()
      .positive()
      .meta({ examples: [1] }),
    check_in: z.iso.date().meta({ examples: ['2027-01-10'] }),
    check_out: z.iso.date().meta({ examples: ['2027-01-12'] }),
    guests: z
      .number()
      .int()
      .min(1)
      .max(50)
      .meta({ examples: [2] }),
  })
  .strict();

const bookingIdParams = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({ as: z.enum(['guest', 'host']).default('guest') });
const actionBody = z.object({ action: z.enum(['confirm', 'reject', 'cancel']) }).strict();

const booking = z.object({
  id: z.number().int(),
  property_id: z.number().int(),
  // Which side of the stay the caller is on.
  side: z.enum(['GUEST', 'HOST']),
  title: z.string(),
  location: z.string(),
  image: z.string().nullable(),
  check_in: calendarDate,
  check_out: calendarDate,
  guests: z.number().int(),
  total_price: z.string(),
  status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED']),
  created_at: isoDate,
  guest_name: z.string(),
  guest_mobile: z.string().nullable(),
  host_name: z.string(),
  host_mobile: z.string().nullable(),
  paid: z.boolean(),
});

const responses = {
  one: z.object({ booking }),
  many: z.object({ bookings: z.array(booking) }),
};

module.exports = { booking, createBookingBody, bookingIdParams, listQuery, actionBody, responses };
