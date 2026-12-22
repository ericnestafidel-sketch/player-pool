ALTER TABLE "contact_requests" ADD COLUMN IF NOT EXISTS "first_reply_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "contact_requests" ADD COLUMN IF NOT EXISTS "nudge_sent_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "contact_requests" ADD COLUMN IF NOT EXISTS "declined_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "contact_requests" ADD COLUMN IF NOT EXISTS "sender_confirmed_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "need_fill_checks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "need_id" uuid NOT NULL,
  "coach_id" text NOT NULL,
  "first_contact_at" timestamp with time zone NOT NULL,
  "ask_sent_at" timestamp with time zone,
  "reminder_sent_at" timestamp with time zone,
  "answer" text DEFAULT 'pending' NOT NULL,
  "answered_at" timestamp with time zone,
  "filled_at" timestamp with time zone,
  "spots_before" integer,
  "time_to_fill_ms" integer,
  "undo_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "need_fill_checks" ADD CONSTRAINT "need_fill_checks_need_id_board_posts_id_fk" FOREIGN KEY ("need_id") REFERENCES "public"."board_posts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "need_fill_checks" ADD CONSTRAINT "need_fill_checks_coach_id_coaches_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "need_fill_checks_need_idx" ON "need_fill_checks" ("need_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "need_fill_checks_coach_idx" ON "need_fill_checks" ("coach_id", "ask_sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contact_requests_nudge_idx" ON "contact_requests" ("nudge_sent_at", "first_reply_at", "created_at");
