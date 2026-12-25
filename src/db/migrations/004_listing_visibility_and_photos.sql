-- Soft delete (bookings must keep their history) and admin moderation.
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS admin_hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- Uploaded listing photos. Kept in the database so no disk or object storage is needed; the
-- browser shrinks them before upload and the API caps the size.
CREATE TABLE IF NOT EXISTS photos (
  id UUID PRIMARY KEY,
  owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime VARCHAR(20) NOT NULL,
  bytes BYTEA NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
