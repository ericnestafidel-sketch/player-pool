ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "pickup_coach" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "pickup_invite" text;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "pickup_event" text;
--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN IF NOT EXISTS "pickup_event" text;
--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN IF NOT EXISTS "spots_filled" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_pickup_event_idx" ON "players" ("pickup_event");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "board_posts_pickup_event_idx" ON "board_posts" ("pickup_event");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coaches_pickup_coach_idx" ON "coaches" ("pickup_coach");
