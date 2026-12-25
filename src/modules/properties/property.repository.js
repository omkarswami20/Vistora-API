// Columns a host may change. Column names never come from the request.
const UPDATABLE = ['title', 'description', 'location', 'price_per_night', 'max_guests'];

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
          'SELECT * FROM properties WHERE id = $1 AND host_id = $2 FOR UPDATE',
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

    // Images, amenities and availability go with it (ON DELETE CASCADE). The host_id condition
    // is the ownership check, in the same statement, so there is no gap between check and delete.
    async deleteProperty(propertyId, hostId) {
      const { rows } = await pg.query(
        'DELETE FROM properties WHERE id = $1 AND host_id = $2 RETURNING id',
        [propertyId, hostId],
      );
      return rows.length > 0;
    },

    // One ACTIVE property with its host's name, images and amenities in a single query (JSON_AGG).
    // The host's email and mobile are deliberately NOT selected: this endpoint is public, so
    // contact details must not be readable by anyone (scraping). Contact goes through bookings.
    // Deactivated listings are not publicly readable by id either (404).
    // DISTINCT is required: joining images AND amenities multiplies the rows before aggregation.
    async findPropertyById(propertyId) {
      const { rows } = await pg.query(
        `SELECT
           p.*,
           u.name AS host_name,
           COALESCE(
             JSON_AGG(DISTINCT JSONB_BUILD_OBJECT('id', pi.id, 'url', pi.url))
             FILTER (WHERE pi.id IS NOT NULL), '[]'
           ) AS images,
           COALESCE(
             JSON_AGG(DISTINCT JSONB_BUILD_OBJECT('id', a.id, 'name', a.name))
             FILTER (WHERE a.id IS NOT NULL), '[]'
           ) AS amenities
         FROM properties p
         JOIN users u ON p.host_id = u.id
         LEFT JOIN property_images pi ON p.id = pi.property_id
         LEFT JOIN property_amenities pa ON p.id = pa.property_id
         LEFT JOIN amenities a ON pa.amenity_id = a.id
         WHERE p.id = $1 AND p.is_active = TRUE
         GROUP BY p.id, u.id`,
        [propertyId],
      );
      return rows[0] ?? null;
    },

    // A host's own listings. Only one join (images), so no row multiplication and no DISTINCT;
    // ORDER BY inside the aggregate keeps the image order stable.
    async findPropertiesByHostId(hostId) {
      const { rows } = await pg.query(
        `SELECT
           p.*,
           COALESCE(
             JSON_AGG(JSONB_BUILD_OBJECT('id', pi.id, 'url', pi.url) ORDER BY pi.id)
             FILTER (WHERE pi.id IS NOT NULL), '[]'
           ) AS images
         FROM properties p
         LEFT JOIN property_images pi ON p.id = pi.property_id
         WHERE p.host_id = $1
         GROUP BY p.id
         ORDER BY p.created_at DESC`,
        [hostId],
      );
      return rows;
    },

    // Public browsing. limit / offset are validated (and capped) by the route's Zod schema.
    async findAllActiveProperties({ limit, offset }) {
      const { rows } = await pg.query(
        `SELECT
           p.id, p.title, p.location, p.price_per_night, p.max_guests, p.created_at,
           COALESCE(
             JSON_AGG(JSONB_BUILD_OBJECT('id', pi.id, 'url', pi.url) ORDER BY pi.id)
             FILTER (WHERE pi.id IS NOT NULL), '[]'
           ) AS images
         FROM properties p
         LEFT JOIN property_images pi ON p.id = pi.property_id
         WHERE p.is_active = TRUE
         GROUP BY p.id
         ORDER BY p.created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      );
      return rows;
    },
  };
}

module.exports = createPropertyRepository;
