// Columns a host may change. Column names never come from the request.
const UPDATABLE = [
  'title',
  'description',
  'location',
  'price_per_night',
  'max_guests',
  'is_active',
];

// What the public may see: live, not deleted, not hidden by an admin, host in good standing.
const PUBLIC = `p.is_active = TRUE AND p.deleted_at IS NULL AND p.admin_hidden = FALSE
  AND u.is_suspended = FALSE`;

const IMAGES = `(SELECT COALESCE(JSON_AGG(JSONB_BUILD_OBJECT('id', pi.id, 'url', pi.url)
  ORDER BY pi.id), '[]') FROM property_images pi WHERE pi.property_id = p.id) AS images`;

// Reviews by suspended guests do not count.
const REVIEWS = `FROM reviews r JOIN bookings rb ON rb.id = r.booking_id
  JOIN users ru ON ru.id = rb.guest_id WHERE rb.property_id = p.id AND ru.is_suspended = FALSE`;
const RATING = `(SELECT ROUND(AVG(r.rating), 1)::float ${REVIEWS}) AS rating,
  (SELECT COUNT(*)::int ${REVIEWS}) AS review_count`;

const ORDER = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price_per_night ASC, p.id DESC',
  price_desc: 'p.price_per_night DESC, p.id DESC',
};

// Builds the WHERE clause of the public search. Values only ever travel as parameters.
function searchConditions({ q, min_price, max_price, guests, amenityIds, check_in, check_out }) {
  const where = [PUBLIC];
  const params = [];
  const add = (value, condition) => {
    params.push(value);
    where.push(condition(`$${params.length}`));
  };

  if (q) {
    // Escape LIKE wildcards so "100%" searches for those characters.
    const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    add(pattern, (n) => `(p.title ILIKE ${n} OR p.location ILIKE ${n})`);
  }
  if (min_price !== undefined) add(min_price, (n) => `p.price_per_night >= ${n}`);
  if (max_price !== undefined) add(max_price, (n) => `p.price_per_night <= ${n}`);
  if (guests) add(guests, (n) => `p.max_guests >= ${n}`);
  if (amenityIds.length > 0) {
    add(
      amenityIds,
      (n) => `(SELECT COUNT(*) FROM property_amenities pa
      WHERE pa.property_id = p.id AND pa.amenity_id = ANY(${n}::int[])) = CARDINALITY(${n}::int[])`,
    );
  }

  if (check_in && check_out) {
    params.push(check_in, check_out);
    where.push(`NOT EXISTS (SELECT 1 FROM bookings b WHERE b.property_id = p.id
      AND b.status = 'CONFIRMED' AND b.check_in < $${params.length}
      AND b.check_out > $${params.length - 1})`);
  }

  return { where, params, add };
}

async function insertImages(client, propertyId, images) {
  if (images.length === 0) return [];
  const { rows } = await client.query(
    `INSERT INTO property_images (property_id, url)
     SELECT $1, UNNEST($2::text[])
     RETURNING id, url`,
    [propertyId, images],
  );
  return rows;
}

async function insertAmenities(client, propertyId, amenityIds) {
  const uniqueIds = [...new Set(amenityIds)];
  if (uniqueIds.length === 0) return [];
  await client.query(
    `INSERT INTO property_amenities (property_id, amenity_id)
     SELECT $1, UNNEST($2::int[])`,
    [propertyId, uniqueIds],
  );
  return selectAmenities(client, propertyId);
}

async function selectAmenities(client, propertyId) {
  const { rows } = await client.query(
    `SELECT a.id, a.name
     FROM amenities a
     JOIN property_amenities pa ON pa.amenity_id = a.id
     WHERE pa.property_id = $1
     ORDER BY a.name ASC`,
    [propertyId],
  );
  return rows;
}

function createPropertyRepository(pg) {
  return {
    async findAllAmenities() {
      const { rows } = await pg.query('SELECT id, name FROM amenities ORDER BY name ASC');
      return rows;
    },

    // Property + images + amenities are saved together in ONE transaction: either everything
    // is stored or nothing is (no half-created listings).
    async createPropertyWithDetails(data, images, amenityIds) {
      const client = await pg.connect(); // a transaction needs one dedicated connection

      try {
        await client.query('BEGIN');

        const { rows } = await client.query(
          `INSERT INTO properties (host_id, title, description, location, price_per_night, max_guests)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [
            data.host_id,
            data.title,
            data.description,
            data.location,
            data.price_per_night,
            data.max_guests,
          ],
        );
        const property = rows[0];

        const savedImages = await insertImages(client, property.id, images);
        const savedAmenities = await insertAmenities(client, property.id, amenityIds);

        await client.query('COMMIT');

        return { ...property, images: savedImages, amenities: savedAmenities };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release(); // always give the connection back to the pool
      }
    },

    // Changes a listing owned by hostId, all or nothing. Returns null when there is no such
    // listing OR it belongs to someone else. `images` / `amenityIds` are replaced when given.
    async updatePropertyWithDetails(propertyId, hostId, fields, images, amenityIds) {
      const client = await pg.connect();

      try {
        await client.query('BEGIN');

        // FOR UPDATE: two edits of the same listing run one after the other.
        const owned = await client.query(
          'SELECT * FROM properties WHERE id = $1 AND host_id = $2 AND deleted_at IS NULL FOR UPDATE',
          [propertyId, hostId],
        );
        let property = owned.rows[0];
        if (!property) {
          await client.query('ROLLBACK');
          return null;
        }

        const columns = UPDATABLE.filter((column) => fields[column] !== undefined);
        if (columns.length > 0) {
          const assignments = columns.map((column, i) => `${column} = $${i + 2}`).join(', ');
          const result = await client.query(
            `UPDATE properties SET ${assignments} WHERE id = $1 RETURNING *`,
            [propertyId, ...columns.map((column) => fields[column])],
          );
          property = result.rows[0];
        }

        if (images !== undefined) {
          await client.query('DELETE FROM property_images WHERE property_id = $1', [propertyId]);
          await insertImages(client, propertyId, images);
        }
        if (amenityIds !== undefined) {
          await client.query('DELETE FROM property_amenities WHERE property_id = $1', [propertyId]);
          await insertAmenities(client, propertyId, amenityIds);
        }

        const savedImages = await client.query(
          'SELECT id, url FROM property_images WHERE property_id = $1 ORDER BY id',
          [propertyId],
        );
        const savedAmenities = await selectAmenities(client, propertyId);

        await client.query('COMMIT');

        return { ...property, images: savedImages.rows, amenities: savedAmenities };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    async hasUpcomingStay(propertyId, hostId) {
      const { rows } = await pg.query(
        `SELECT 1 FROM bookings b JOIN properties p ON p.id = b.property_id
         WHERE p.id = $1 AND p.host_id = $2 AND b.status = 'CONFIRMED'
           AND b.check_out >= CURRENT_DATE LIMIT 1`,
        [propertyId, hostId],
      );
      return rows.length > 0;
    },

    // Soft delete: the row stays for booking history but disappears everywhere else. The host_id
    // condition is the ownership check, in the same statement. Open requests are declined with it.
    async deleteProperty(propertyId, hostId) {
      const { rows } = await pg.query(
        `WITH removed AS (
           UPDATE properties SET deleted_at = NOW(), is_active = FALSE
           WHERE id = $1 AND host_id = $2 AND deleted_at IS NULL
           RETURNING id
         ), declined AS (
           UPDATE bookings SET status = 'REJECTED'
           WHERE status = 'PENDING' AND property_id IN (SELECT id FROM removed)
         )
         SELECT id FROM removed`,
        [propertyId, hostId],
      );
      return rows.length > 0;
    },

    async hasSameListing(hostId, title, location, exceptId = 0) {
      const { rows } = await pg.query(
        `SELECT 1 FROM properties
         WHERE host_id = $1 AND LOWER(title) = LOWER($2) AND LOWER(location) = LOWER($3)
           AND deleted_at IS NULL AND id <> $4`,
        [hostId, title, location, exceptId],
      );
      return rows.length > 0;
    },

    async savePhoto(id, ownerId, mime, bytes) {
      await pg.query('INSERT INTO photos (id, owner_id, mime, bytes) VALUES ($1, $2, $3, $4)', [
        id,
        ownerId,
        mime,
        bytes,
      ]);
    },

    async findPhoto(id) {
      const { rows } = await pg.query('SELECT mime, bytes FROM photos WHERE id = $1', [id]);
      return rows[0] ?? null;
    },

    // One publicly visible property with the host's name, images and amenities.
    // The host's email and mobile are deliberately NOT selected: this endpoint is public.
    async findPropertyById(propertyId) {
      const { rows } = await pg.query(
        `SELECT p.*, u.name AS host_name, ${IMAGES}, ${RATING},
           (SELECT COALESCE(JSON_AGG(JSONB_BUILD_OBJECT(
              'name', SPLIT_PART(ru.name, ' ', 1), 'rating', r.rating, 'comment', r.comment,
              'reply', r.reply, 'date', TO_CHAR(r.created_at, 'YYYY-MM-DD'))
              ORDER BY r.created_at DESC), '[]') ${REVIEWS}) AS reviews,
           (SELECT COALESCE(JSON_AGG(JSONB_BUILD_OBJECT('id', a.id, 'name', a.name)
              ORDER BY a.name), '[]')
            FROM property_amenities pa JOIN amenities a ON a.id = pa.amenity_id
            WHERE pa.property_id = p.id) AS amenities,
           (SELECT COALESCE(JSON_AGG(JSONB_BUILD_OBJECT(
              'check_in', TO_CHAR(b.check_in, 'YYYY-MM-DD'),
              'check_out', TO_CHAR(b.check_out, 'YYYY-MM-DD')) ORDER BY b.check_in), '[]')
            FROM bookings b
            WHERE b.property_id = p.id AND b.status = 'CONFIRMED'
              AND b.check_out >= CURRENT_DATE) AS booked
         FROM properties p
         JOIN users u ON p.host_id = u.id
         WHERE p.id = $1 AND ${PUBLIC}`,
        [propertyId],
      );
      return rows[0] ?? null;
    },

    // A host's own listings, including paused and hidden ones.
    async findPropertiesByHostId(hostId) {
      const { rows } = await pg.query(
        `SELECT p.*, ${IMAGES}, ${RATING}
         FROM properties p
         WHERE p.host_id = $1 AND p.deleted_at IS NULL
         ORDER BY p.created_at DESC, p.id DESC`,
        [hostId],
      );
      return rows;
    },

    // Public search. All inputs are validated by the route's Zod schema.
    async searchProperties(filters) {
      const { where, params, add } = searchConditions(filters);
      const conditions = where.join(' AND ');
      const count = await pg.query(
        `SELECT COUNT(*)::int AS total FROM properties p JOIN users u ON u.id = p.host_id
         WHERE ${conditions}`,
        [...params],
      );

      add(filters.limit, () => 'TRUE');
      add(filters.offset, () => 'TRUE');
      where.splice(-2);
      const { rows } = await pg.query(
        `SELECT p.id, p.title, p.location, p.price_per_night, p.max_guests, p.created_at, ${IMAGES},
           ${RATING}
         FROM properties p JOIN users u ON u.id = p.host_id
         WHERE ${conditions}
         ORDER BY ${ORDER[filters.sort]}
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      return { total: count.rows[0].total, properties: rows };
    },
  };
}

module.exports = createPropertyRepository;
