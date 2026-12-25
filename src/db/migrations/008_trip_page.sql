-- What a guest needs before arriving. One per listing, shown only to guests with a confirmed stay.
CREATE TABLE IF NOT EXISTS arrival_guides (
  property_id INT PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE,
  address VARCHAR(300) NOT NULL,
  check_in_time VARCHAR(5) NOT NULL,
  check_out_time VARCHAR(5) NOT NULL,
  wifi VARCHAR(150),
  house_rules VARCHAR(1000),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS booking_messages (
  id SERIAL PRIMARY KEY,
  booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  sender_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_booking_messages_booking ON booking_messages(booking_id, id);
