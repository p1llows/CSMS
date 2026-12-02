-- Add optional half-day session credit for 4-session events
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS allow_half_credit BOOLEAN NOT NULL DEFAULT false;
