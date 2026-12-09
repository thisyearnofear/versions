-- Durable CPM completion refund evidence. Additive and safe after backup
-- through the documented production schema workflow.
ALTER TABLE "slots" ADD COLUMN IF NOT EXISTS "completion_refund_tx_hash" text;
--> statement-breakpoint
ALTER TABLE "slots" ADD COLUMN IF NOT EXISTS "completion_refund_usdc" text;
--> statement-breakpoint
ALTER TABLE "slots" ADD COLUMN IF NOT EXISTS "completion_refund_mock" boolean NOT NULL DEFAULT false;
