ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "utm_source" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "utm_medium" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "utm_campaign" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "utm_content" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "utm_term" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "landing_page" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "first_touch_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "utm_source" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "utm_medium" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "utm_campaign" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "utm_content" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "utm_term" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "landing_page" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "first_touch_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_utm_content_idx" ON "players" ("utm_content");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coaches_utm_content_idx" ON "coaches" ("utm_content");
