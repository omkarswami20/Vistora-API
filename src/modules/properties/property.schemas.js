const { z } = require('zod');
const { isoDate } = require('../../validators/common.validation');

// ---------- requests ----------
// The editable fields of a listing. Defaults are added only for creation: a partial update must not
// turn a missing `images` into an empty list and wipe the photos.
const listingFields = {
  title: z
    .string({ error: 'Title is required' })
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(150, 'Title cannot exceed 150 characters')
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
    .positive('Price per night must be greater than 0')
    .meta({ examples: [2500] }),

  max_guests: z
    .number({ error: 'Max guests is required' })
    .int('Max guests must be an integer')
    .min(1, 'Property must accommodate at least 1 guest')
    .meta({ examples: [4] }),

  images: z
    .array(
      z
        .url({ protocol: /^https?$/, error: 'Each image must be a valid http(s) URL' })
        .max(500, 'Image URLs cannot exceed 500 characters'),
    )
    .max(20, 'A listing can have at most 20 images')
    .meta({ description: 'Image URLs (files are not uploaded)' }),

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
const updatePropertyBody = z
  .object(
    Object.fromEntries(
      Object.entries(listingFields).map(([name, schema]) => [name, schema.optional()]),
    ),
  )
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

// Public listing is paginated: ?limit=20&offset=0 (limit is capped at 100).
const listQuery = z.object({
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
  created_at: isoDate,
});

const propertyWithImages = propertyRow.extend({ images: z.array(image) });

const propertyDetails = propertyRow.extend({
  images: z.array(image),
  amenities: z.array(amenity),
});

// Public detail page shows the host's name only. Never add contact details here: the endpoint
// needs no login, and the serializer would then publish them to everyone.
const publicPropertyDetails = propertyDetails.extend({
  host_name: z.string(),
});

const listItem = z.object({
  id: z.number().int(),
  title: z.string(),
  location: z.string(),
  price_per_night: z.string(),
  max_guests: z.number().int(),
  created_at: isoDate,
  images: z.array(image),
});

const responses = {
  generated: z.object({ description: z.string() }),
  amenities: z.object({ amenities: z.array(amenity) }),
  created: z.object({ message: z.string(), property: propertyDetails }),
  updated: z.object({ message: z.string(), property: propertyDetails }),
  deleted: z.object({ message: z.string() }),
  details: z.object({ property: publicPropertyDetails }),
  mine: z.object({ count: z.number().int(), properties: z.array(propertyWithImages) }),
  list: z.object({ count: z.number().int(), properties: z.array(listItem) }),
};

module.exports = {
  generateDescriptionBody,
  createPropertyBody,
  updatePropertyBody,
  propertyIdParams,
  listQuery,
  responses,
};
