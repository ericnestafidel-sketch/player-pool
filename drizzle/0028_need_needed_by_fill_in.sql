ALTER TABLE "board_posts" ADD COLUMN IF NOT EXISTS "needed_by" date;
--> statement-breakpoint
ALTER TABLE "board_posts" ADD COLUMN IF NOT EXISTS "fill_in" boolean DEFAULT false NOT NULL;
