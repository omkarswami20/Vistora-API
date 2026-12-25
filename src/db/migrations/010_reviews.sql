-- One review per stay, written by its guest after check-out. The host may reply once.
CREATE TABLE IF NOT EXISTS reviews (
  booking_id INT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment VARCHAR(1000) NOT NULL,
  reply VARCHAR(1000),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
