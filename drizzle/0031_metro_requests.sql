DO $$ BEGIN
  CREATE TYPE "public"."metro_request_role" AS ENUM('coach', 'parent');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "metro_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "email" text NOT NULL,
  "metro" text NOT NULL,
  "metro_key" text NOT NULL,
  "role" "metro_request_role" NOT NULL,
  "utm_source" text,
  "utm_medium" text,
  "utm_campaign" text,
  "utm_content" text,
  "utm_term" text,
  "landing_page" text,
  "first_touch_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "metro_requests_email_metro_unique" ON "metro_requests" ("email", "metro_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "metro_requests_metro_idx" ON "metro_requests" ("metro_key");
