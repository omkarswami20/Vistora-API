-- A PRETEND payment: no money moves and no card data is ever collected. One per booking.
CREATE TABLE IF NOT EXISTS payments (
  booking_id INT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  amount DECIMAL(12, 2) NOT NULL,
  reference VARCHAR(40) NOT NULL,
  paid_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
