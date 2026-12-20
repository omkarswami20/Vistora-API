-- Brute-force protection and single-use OTP tickets.

-- Failed OTP / MPIN attempts per account. After too many, locked_until blocks further tries.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS failed_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP WITH TIME ZONE;

-- An OTP ticket (the 2-minute proof that the OTP step is done) may be exchanged exactly once.
-- The ticket's jti is inserted when it is used; a second insert of the same jti fails.
CREATE TABLE IF NOT EXISTS used_otp_tickets (
  jti TEXT PRIMARY KEY,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_used_otp_tickets_expires_at ON used_otp_tickets(expires_at);
