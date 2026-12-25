const { z } = require('zod');
const { isoDate, calendarDate } = require('../../validators/common.validation');

// ---------- requests ----------
// Either an external http(s) link or a photo uploaded to this API.
const imageUrl = z.union(
  [
    z.url({ protocol: /^https?$/ }).max(500),
    z.string().regex(/^\/api\/properties\/photos\/[0-9a-f-]{36}$/),
  ],
  { error: 'Each image must be an uploaded photo or a valid http(s) URL' },
);

// The editable fields of a listing. Defaults are added only for creation: a partial update must not
// turn a missing `images` into an empty list and wipe the photos.
const listingFields = {
  title: z
    .string({ error: 'Title is required' })
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(100, 'Title cannot exceed 100 characters')
    .meta({ examples: ['Lake view cottage'] }),

  description: z.string().trim().max(2000, 'Description cannot exceed 2000 characters'),

  location: z
    .string({ error: 'Location is required' })
    .trim()
    .min(2, 'Location must be at least 2 characters')
    .max(150, 'Location cannot exceed 150 characters')
    .meta({ examples: ['Pune'] }),

  price_per_night: z
    .number({ error: 'Price per night is required' })
    .min(100, 'Price per night must be at least 100')
    .max(1000000, 'Price per night cannot exceed 10,00,000')
    .meta({ examples: [2500] }),

  max_guests: z
    .number({ error: 'Max people is required' })
    .int('Max people must be a whole number')
    .min(1, 'Property must accommodate at least 1 person')
    .max(50, 'A listing can take at most 50 people')
    .meta({ examples: [4] }),

  images: z
    .array(imageUrl)
    .max(20, 'A listing can have at most 20 images')
    .meta({ description: 'Uploaded photo paths or http(s) URLs' }),

  amenity_ids: z
    .array(z.number().int('Amenity ID must be an integer').positive())
    .max(50)
    .meta({ description: 'Ids from GET /api/properties/amenities' }),
};

const createPropertyBody = z
  .object({
    ...listingFields,
    description: listingFields.description.optional(),
    images: listingFields.images.default([]),
    amenity_ids: listingFields.amenity_ids.default([]),
  })
  .strict();

// PATCH: send only what changes. `images` and `amenity_ids` replace the whole list.
// `is_active: false` takes a listing off the site without deleting it.
const updatePropertyBody = z
  .object({
    ...Object.fromEntries(
      Object.entries(listingFields).map(([name, schema]) => [name, schema.optional()]),
    ),
    is_active: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field to update');

// What the host has typed so far. Every field is length-capped: it all goes into the LLM prompt.
const generateDescriptionBody = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    location: z.string().trim().min(2, 'Location must be at least 2 characters').max(150),
    max_guests: z.number().int().min(1).max(100).optional(),
    amenities: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
    highlights: z.string().trim().max(500, 'Highlights cannot exceed 500 characters').optional(),
  })
  .strict();

const propertyIdParams = z.object({
  id: z.coerce
    .number({ error: 'Invalid property ID. It must be a positive integer' })
    .int('Invalid property ID. It must be a positive integer')
    .positive('Invalid property ID. It must be a positive integer'),
});

const photoIdParams = z.object({ id: z.uuid('Invalid photo id') });

// Public search. Every filter is optional.
const listQuery = z.object({
  q: z.string().trim().max(100).optional().meta({ description: 'Matches title or location' }),
  min_price: z.coerce.number().min(0).optional(),
  max_price: z.coerce.number().min(0).optional(),
  guests: z.coerce.number().int().min(1).max(50).optional(),
  amenities: z
    .string()
    .regex(/^\d+(,\d+)*$/, 'Use comma separated amenity ids')
    .max(200)
    .optional()
    .meta({ description: 'Comma separated ids; a listing must have all of them' }),
  check_in: z.iso.date().optional(),
  check_out: z.iso.date().optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

// ---------- responses ----------
const image = z.object({ id: z.number().int(), url: z.string() });
const amenity = z.object({ id: z.number().int(), name: z.string() });

// A row of the `properties` table. price_per_night is NUMERIC, which pg returns as a string.
const propertyRow = z.object({
  id: z.number().int(),
  host_id: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  location: z.string(),
  price_per_night: z.string(),
  max_guests: z.number().int(),
  is_active: z.boolean(),
  admin_hidden: z.boolean().optional(),
  created_at: isoDate,
});

const rating = {
  rating: z.number().nullable().optional(),
  review_count: z.number().int().optional(),
};
const review = z.object({
  name: z.string(),
  rating: z.number().int(),
  comment: z.string(),
  reply: z.string().nullable(),
  date: calendarDate,
});

const propertyWithImages = propertyRow.extend({ images: z.array(image), ...rating });

const propertyDetails = propertyRow.extend({
  images: z.array(image),
  amenities: z.array(amenity),
});

// Public detail page shows the host's name only. Never add contact details here: the endpoint
// needs no login, and the serializer would then publish them to everyone.
const publicPropertyDetails = propertyDetails.extend({
  host_name: z.string(),
  ...rating,
  reviews: z.array(review).optional(),
  booked: z.array(z.object({ check_in: calendarDate, check_out: calendarDate })).optional(),
});

const listItem = z.object({
  id: z.number().int(),
  title: z.string(),
  location: z.string(),
  price_per_night: z.string(),
  max_guests: z.number().int(),
  created_at: isoDate,
  images: z.array(image),
  ...rating,
});

const responses = {
  generated: z.object({ description: z.string() }),
  amenities: z.object({ amenities: z.array(amenity) }),
  uploaded: z.object({ url: z.string() }),
  created: z.object({ message: z.string(), property: propertyDetails }),
  updated: z.object({ message: z.string(), property: propertyDetails }),
  deleted: z.object({ message: z.string() }),
  details: z.object({ property: publicPropertyDetails }),
  mine: z.object({ count: z.number().int(), properties: z.array(propertyWithImages) }),
  list: z.object({
    count: z.number().int(),
    total: z.number().int(),
    properties: z.array(listItem),
  }),
};

module.exports = {
  generateDescriptionBody,
  createPropertyBody,
  updatePropertyBody,
  propertyIdParams,
  photoIdParams,
  listQuery,
  responses,
};
