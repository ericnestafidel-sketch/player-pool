CREATE TABLE IF NOT EXISTS "coach_search_alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "coach_id" text NOT NULL,
  "age_group" text DEFAULT '' NOT NULL,
  "position" text DEFAULT '' NOT NULL,
  "skill_level" text DEFAULT '' NOT NULL,
  "state" text DEFAULT '' NOT NULL,
  "county" text DEFAULT '' NOT NULL,
  "radius_miles" integer DEFAULT 45 NOT NULL,
  "weekend" text DEFAULT '' NOT NULL,
  "status" text DEFAULT '' NOT NULL,
  "paused" boolean DEFAULT false NOT NULL,
  "last_notified_at" timestamp with time zone,
  "notify_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "coach_search_alerts" ADD CONSTRAINT "coach_search_alerts_coach_id_coaches_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coach_search_alerts_coach_idx" ON "coach_search_alerts" ("coach_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coach_search_alerts_active_idx" ON "coach_search_alerts" ("paused", "coach_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coach_search_alert_sends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "coach_id" text NOT NULL,
  "player_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "coach_search_alert_sends" ADD CONSTRAINT "coach_search_alert_sends_coach_id_coaches_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "coach_search_alert_sends" ADD CONSTRAINT "coach_search_alert_sends_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "coach_search_alert_sends_coach_player_unique" ON "coach_search_alert_sends" ("coach_id", "player_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coach_empty_searches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "coach_id" text NOT NULL,
  "age_group" text DEFAULT '' NOT NULL,
  "position" text DEFAULT '' NOT NULL,
  "state" text DEFAULT '' NOT NULL,
  "county" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "coach_empty_searches" ADD CONSTRAINT "coach_empty_searches_coach_id_coaches_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coach_empty_searches_created_idx" ON "coach_empty_searches" ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_delivery_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" text NOT NULL,
  "email_id" text,
  "event_type" text NOT NULL,
  "recipient" text DEFAULT '' NOT NULL,
  "bounce_type" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_delivery_events_event_id_unique" ON "email_delivery_events" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_delivery_events_type_idx" ON "email_delivery_events" ("event_type", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_suppressions" (
  "email" text PRIMARY KEY NOT NULL,
  "reason" text NOT NULL,
  "event_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "cleared_at" timestamp with time zone,
  "cleared_by" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_suppressions_active_idx" ON "email_suppressions" ("cleared_at", "created_at");
