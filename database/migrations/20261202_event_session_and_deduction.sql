-- Add attendance session mode and penalty deduction support to events
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS is_multi_session BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deduction_hours INTEGER NOT NULL DEFAULT 0;

-- Backfill existing FRC events as single-session
UPDATE events
SET is_multi_session = false
WHERE UPPER(type) = 'FRC';
