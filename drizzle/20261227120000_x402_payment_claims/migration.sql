-- Circle-facilitated x402 resource-payment replay boundary. Additive only.
CREATE TABLE IF NOT EXISTS "x402_payment_claims" (
  "payment_id" text PRIMARY KEY,
  "payer_wallet" text NOT NULL,
  "resource_url" text NOT NULL,
  "request_hash" text NOT NULL,
  "payload_hash" text NOT NULL,
  "authorization_nonce" text NOT NULL,
  "scheme" text NOT NULL,
  "network" text NOT NULL,
  "asset" text NOT NULL,
  "pay_to" text NOT NULL,
  "amount_micro_usdc" text NOT NULL,
  "status" text NOT NULL DEFAULT 'processing',
  "facilitator_transaction" text,
  "facilitator_payment_id" text,
  "facilitator_status_url" text,
  "response_body" jsonb,
  "error_reason" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "settled_at" timestamp
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_x402_payment_claims_payer" ON "x402_payment_claims" ("payer_wallet");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_x402_payment_claims_status" ON "x402_payment_claims" ("status", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_x402_payment_claims_nonce" ON "x402_payment_claims" ("authorization_nonce");
