CREATE TABLE IF NOT EXISTS "affiliate_touches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid,
	"coach_id" text,
	"source" text NOT NULL,
	"medium" text NOT NULL,
	"campaign" text DEFAULT '' NOT NULL,
	"landed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "affiliate_touches_one_subject" CHECK (
		("player_id" IS NOT NULL AND "coach_id" IS NULL) OR
		("player_id" IS NULL AND "coach_id" IS NOT NULL)
	)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "affiliate_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"touch_id" uuid NOT NULL,
	"player_id" uuid,
	"need_id" uuid,
	"kind" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"state" text,
	"age_group" text,
	"verified_at" timestamp with time zone,
	"ineligible_reason" text,
	"paid_at" timestamp with time zone,
	"payout_month" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "affiliate_payouts_one_subject" CHECK (
		("kind" = 'player' AND "player_id" IS NOT NULL AND "need_id" IS NULL) OR
		("kind" = 'need' AND "need_id" IS NOT NULL AND "player_id" IS NULL)
	)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "funnel_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_key" text NOT NULL,
	"audience" text NOT NULL,
	"event" text NOT NULL,
	"step" text DEFAULT '' NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "funnel_links" (
	"session_key" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"audience" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "signup_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"audience" text NOT NULL,
	"user_id" text,
	"email" text,
	"step" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resume_sent_at" timestamp with time zone,
	"rescue_opt_in" boolean DEFAULT false NOT NULL,
	"rescue_opt_in_at" timestamp with time zone,
	"rescue_purpose" text,
	"rescue_sent_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"unsubscribe_token" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "affiliate_touches" ADD CONSTRAINT "affiliate_touches_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "affiliate_touches" ADD CONSTRAINT "affiliate_touches_coach_id_coaches_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_touch_id_affiliate_touches_id_fk" FOREIGN KEY ("touch_id") REFERENCES "public"."affiliate_touches"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_need_id_board_posts_id_fk" FOREIGN KEY ("need_id") REFERENCES "public"."board_posts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "funnel_links" ADD CONSTRAINT "funnel_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "signup_drafts" ADD CONSTRAINT "signup_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_touches_player_unique" ON "affiliate_touches" ("player_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_touches_coach_unique" ON "affiliate_touches" ("coach_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_payouts_player_unique" ON "affiliate_payouts" ("player_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_payouts_need_unique" ON "affiliate_payouts" ("need_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "affiliate_payouts_touch_idx" ON "affiliate_payouts" ("touch_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "funnel_events_once" ON "funnel_events" ("session_key","audience","event","step");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "funnel_events_audience_idx" ON "funnel_events" ("audience","is_test");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "funnel_links_user_idx" ON "funnel_links" ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "signup_drafts_token_unique" ON "signup_drafts" ("token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "signup_drafts_unsubscribe_unique" ON "signup_drafts" ("unsubscribe_token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "signup_drafts_user_idx" ON "signup_drafts" ("user_id");
