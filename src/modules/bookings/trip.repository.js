// What belongs to one confirmed stay: the arrival guide and the chat.
function createTripRepository(pg) {
  async function one(sql, params) {
    const { rows } = await pg.query(sql, params);
    return rows[0] ?? null;
  }
  const GUIDE = 'address, check_in_time, check_out_time, wifi, house_rules';

  return {
    findOwnProperty(propertyId, hostId) {
      return one(
        'SELECT id FROM properties WHERE id = $1 AND host_id = $2 AND deleted_at IS NULL',
        [propertyId, hostId],
      );
    },

    findGuide(propertyId) {
      return one(`SELECT ${GUIDE} FROM arrival_guides WHERE property_id = $1`, [propertyId]);
    },

    saveGuide(propertyId, { address, check_in_time, check_out_time, wifi, house_rules }) {
      return one(
        `INSERT INTO arrival_guides (property_id, ${GUIDE})
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (property_id) DO UPDATE SET address = $2, check_in_time = $3,
           check_out_time = $4, wifi = $5, house_rules = $6, updated_at = NOW()
         RETURNING ${GUIDE}`,
        [propertyId, address, check_in_time, check_out_time, wifi || null, house_rules || null],
      );
    },

    findPayment(bookingId) {
      return one('SELECT reference, amount, paid_at FROM payments WHERE booking_id = $1', [
        bookingId,
      ]);
    },

    // The primary key makes a second payment impossible: it returns null.
    addPayment(bookingId, amount, reference) {
      return one(
        `INSERT INTO payments (booking_id, amount, reference) VALUES ($1, $2, $3)
         ON CONFLICT (booking_id) DO NOTHING RETURNING reference, amount, paid_at`,
        [bookingId, amount, reference],
      );
    },

    findReview(bookingId) {
      return one('SELECT rating, comment, reply, created_at FROM reviews WHERE booking_id = $1', [
        bookingId,
      ]);
    },

    addReview(bookingId, rating, comment) {
      return one(
        `INSERT INTO reviews (booking_id, rating, comment) VALUES ($1, $2, $3)
         ON CONFLICT (booking_id) DO NOTHING RETURNING rating, comment, reply, created_at`,
        [bookingId, rating, comment],
      );
    },

    // Only the first reply is stored.
    addReply(bookingId, reply) {
      return one(
        `UPDATE reviews SET reply = $2 WHERE booking_id = $1 AND reply IS NULL
         RETURNING rating, comment, reply, created_at`,
        [bookingId, reply],
      );
    },

    // The newest 200, oldest first.
    async listMessages(bookingId) {
      const { rows } = await pg.query(
        `SELECT * FROM (
           SELECT m.id, m.body, m.sender_id, u.name AS sender_name, m.created_at
           FROM booking_messages m JOIN users u ON u.id = m.sender_id
           WHERE m.booking_id = $1 ORDER BY m.id DESC LIMIT 200
         ) latest ORDER BY id`,
        [bookingId],
      );
      return rows;
    },

    addMessage(bookingId, senderId, body) {
      return one(
        `INSERT INTO booking_messages (booking_id, sender_id, body) VALUES ($1, $2, $3)
         RETURNING id, body, sender_id, created_at`,
        [bookingId, senderId, body],
      );
    },
  };
}

module.exports = createTripRepository;
