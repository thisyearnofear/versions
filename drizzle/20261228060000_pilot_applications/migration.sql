-- Founding-pilot intake. Additive only; public CRM capture, not marketplace state.
CREATE TABLE IF NOT EXISTS "pilot_applications" (
  "id" text PRIMARY KEY,
  "role" text NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL,
  "organization" text,
  "link" text,
  "niche" text,
  "message" text,
  "source" text NOT NULL DEFAULT 'pilot_page',
  "status" text NOT NULL DEFAULT 'new',
  "consent_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "pilot_applications_role_check" CHECK ("role" IN ('supplier', 'channel', 'agent')),
  CONSTRAINT "pilot_applications_status_check" CHECK ("status" IN ('new', 'contacted', 'accepted', 'declined'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pilot_applications_role_status" ON "pilot_applications" ("role", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pilot_applications_email" ON "pilot_applications" ("email");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pilot_applications_created" ON "pilot_applications" ("created_at");
