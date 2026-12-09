-- Immutable revision payload snapshots. Evidence queued for Walrus must keep
-- the state it described at enqueue time even if publication is delayed until
-- after the placement lifecycle advances.
ALTER TABLE "morse_entries" ADD COLUMN IF NOT EXISTS "payload_json" jsonb;
