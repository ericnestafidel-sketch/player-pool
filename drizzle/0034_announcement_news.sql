-- Player Pool news preference, on by default, plus announcement send log.
-- Guarded, so a second run is a no-op.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "news_emails" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcement_campaigns" (
  "key" text PRIMARY KEY NOT NULL,
  "subject" text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcement_sends" (
  "announcement_key" text NOT NULL,
  "email" text NOT NULL,
  "user_id" text NOT NULL,
  "status" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "announcement_sends_announcement_key_email_pk" PRIMARY KEY ("announcement_key", "email")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "announcement_sends" ADD CONSTRAINT "announcement_sends_announcement_key_announcement_campaigns_key_fk" FOREIGN KEY ("announcement_key") REFERENCES "public"."announcement_campaigns"("key") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "announcement_sends_key_status_idx" ON "announcement_sends" ("announcement_key", "status");
