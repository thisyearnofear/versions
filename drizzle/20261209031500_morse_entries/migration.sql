-- Morse/Walrus publication queue. Evidence pointers only — never payment
-- state. Additive and safe to apply after backup through the documented
-- production schema workflow; do not use it as a substitute for that workflow.
CREATE TABLE IF NOT EXISTS "morse_entries" (
  "id" text PRIMARY KEY,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "collection_name" text NOT NULL,
  "entry_name" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "network" text NOT NULL DEFAULT 'testnet',
  "publication_id" text,
  "entry_id" text,
  "revision_id" text,
  "blob_id" text,
  "blob_object_id" text,
  "digest" text,
  "blob_url" text,
  "content_sha256" text,
  "error" text,
  "mock" boolean NOT NULL DEFAULT false,
  "attempt_count" integer NOT NULL DEFAULT 0,
  "published_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "morse_entity_type_check" CHECK ("entity_type" IN ('listing', 'slot_receipt')),
  CONSTRAINT "morse_status_check" CHECK ("status" IN ('pending', 'published', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_morse_entity_collection"
  ON "morse_entries" ("entity_type", "entity_id", "collection_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_morse_entity"
  ON "morse_entries" ("entity_type", "entity_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_morse_status"
  ON "morse_entries" ("status", "created_at");
