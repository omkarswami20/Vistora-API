const { z } = require('zod');
const { isoDate } = require('../../validators/common.validation');
const { booking } = require('./booking.schemas');

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24 hour time like 14:00')
  .meta({ examples: ['14:00'] });

const guideBody = z
  .object({
    address: z.string().trim().min(5, 'Give the full address').max(300),
    check_in_time: time,
    check_out_time: time,
    wifi: z.string().trim().max(150).optional(),
    house_rules: z.string().trim().max(1000).optional(),
  })
  .strict();

const messageBody = z.object({ body: z.string().trim().min(1).max(1000) }).strict();

const reviewBody = z
  .object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().min(3).max(1000) })
  .strict();
const replyBody = z.object({ reply: z.string().trim().min(1).max(1000) }).strict();

const review = z.object({
  rating: z.number().int(),
  comment: z.string(),
  reply: z.string().nullable(),
  created_at: isoDate,
});

const guide = z.object({
  address: z.string(),
  check_in_time: z.string(),
  check_out_time: z.string(),
  wifi: z.string().nullable(),
  house_rules: z.string().nullable(),
});

const message = z.object({
  id: z.number().int(),
  body: z.string(),
  sender_name: z.string(),
  mine: z.boolean(),
  created_at: isoDate,
});

const payment = z.object({ reference: z.string(), amount: z.string(), paid_at: isoDate });

const responses = {
  trip: z.object({
    booking,
    guide: guide.nullable(),
    payment: payment.nullable(),
    review: review.nullable(),
  }),
  review: z.object({ review }),
  payment: z.object({ payment }),
  guide: z.object({ guide: guide.nullable() }),
  messages: z.object({ messages: z.array(message) }),
  message: z.object({ message }),
};

module.exports = { guideBody, messageBody, reviewBody, replyBody, responses };
