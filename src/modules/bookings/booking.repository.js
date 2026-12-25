const COLUMNS = `b.id, b.property_id, b.guest_id, b.guests, b.total_price, b.status, b.created_at,
  TO_CHAR(b.check_in, 'YYYY-MM-DD') AS check_in, TO_CHAR(b.check_out, 'YYYY-MM-DD') AS check_out`;

// Contact details are selected for both sides; the service removes them until CONFIRMED.
const DETAILS = `SELECT ${COLUMNS}, p.title, p.location, p.host_id,
    (SELECT url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.id LIMIT 1) AS image,
    g.name AS guest_name, g.mobile AS guest_mobile,
    h.name AS host_name, h.mobile AS host_mobile,
    EXISTS (SELECT 1 FROM payments pay WHERE pay.booking_id = b.id) AS paid
  FROM bookings b
  JOIN properties p ON p.id = b.property_id
  JOIN users g ON g.id = b.guest_id
  JOIN users h ON h.id = p.host_id`;

function createBookingRepository(pg) {
  async function one(sql, params) {
    const { rows } = await pg.query(sql, params);
    return rows[0] ?? null;
  }

  return {
    findBookableProperty(propertyId) {
      return one(
        `SELECT p.id, p.host_id, p.price_per_night, p.max_guests
         FROM properties p JOIN users u ON u.id = p.host_id
         WHERE p.id = $1 AND p.is_active = TRUE AND p.deleted_at IS NULL
           AND p.admin_hidden = FALSE AND u.is_suspended = FALSE`,
        [propertyId],
      );
    },

    // Is there a confirmed stay, or this guest's own open request, on any of these nights?
    findClash(propertyId, guestId, checkIn, checkOut) {
      return one(
        `SELECT status FROM bookings
         WHERE property_id = $1 AND check_in < $4 AND check_out > $3
           AND (status = 'CONFIRMED' OR (status = 'PENDING' AND guest_id = $2))
         LIMIT 1`,
        [propertyId, guestId, checkIn, checkOut],
      );
    },

    create({ propertyId, guestId, checkIn, checkOut, guests, total }) {
      return one(
        `INSERT INTO bookings (property_id, guest_id, check_in, check_out, guests, total_price)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [propertyId, guestId, checkIn, checkOut, guests, total],
      );
    },

    findById(id) {
      return one(`${DETAILS} WHERE b.id = $1`, [id]);
    },

    async listForGuest(guestId) {
      const { rows } = await pg.query(`${DETAILS} WHERE b.guest_id = $1 ORDER BY b.check_in DESC`, [
        guestId,
      ]);
      return rows;
    },

    async listForHost(hostId) {
      const { rows } = await pg.query(`${DETAILS} WHERE p.host_id = $1 ORDER BY b.check_in DESC`, [
        hostId,
      ]);
      return rows;
    },

    // Changes the status only if it is still what the caller saw (no lost updates).
    updateStatus(id, from, to) {
      return one(`UPDATE bookings SET status = $3 WHERE id = $1 AND status = $2 RETURNING id`, [
        id,
        from,
        to,
      ]);
    },
  };
}

module.exports = createBookingRepository;
