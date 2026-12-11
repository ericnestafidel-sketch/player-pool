ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "invite_code" text;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "invite_issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "referred_by_coach_id" text;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "referral_attributed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "referral_source" text;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "referral_landed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "coaches_invite_code_unique" ON "coaches" ("invite_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coaches_referred_by_idx" ON "coaches" ("referred_by_coach_id");--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'coaches_no_self_referral') THEN
    ALTER TABLE "coaches" ADD CONSTRAINT "coaches_no_self_referral"
      CHECK ("referred_by_coach_id" IS NULL OR "referred_by_coach_id" <> "user_id");
  END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'coaches_referral_pair') THEN
    ALTER TABLE "coaches" ADD CONSTRAINT "coaches_referral_pair" CHECK (
      ("referred_by_coach_id" IS NULL AND "referral_source" IS NULL AND "referral_attributed_at" IS NULL)
      OR
      ("referred_by_coach_id" IS NOT NULL AND "referral_source" IN ('link', 'manual') AND "referral_attributed_at" IS NOT NULL)
    );
  END IF;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referral_holds" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "referred_coach_id" text NOT NULL REFERENCES "coaches"("user_id") ON DELETE CASCADE,
  "need_id" uuid NOT NULL REFERENCES "board_posts"("id") ON DELETE CASCADE,
  "posted_at" timestamp with time zone NOT NULL,
  "status" text NOT NULL,
  "clear_reason" text,
  "cleared_at" timestamp with time zone,
  "voided_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "referral_holds_status_check" CHECK ("status" IN ('holding', 'cleared', 'void'))
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_holds_referred_need_unique" ON "referral_holds" ("referred_coach_id", "need_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_holds_status_idx" ON "referral_holds" ("status", "posted_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referral_credits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "owner_coach_id" text NOT NULL REFERENCES "coaches"("user_id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "referred_coach_id" text NOT NULL REFERENCES "coaches"("user_id") ON DELETE CASCADE,
  "need_id" uuid REFERENCES "board_posts"("id") ON DELETE SET NULL,
  "status" text NOT NULL,
  "banked_at" timestamp with time zone,
  "assigned_at" timestamp with time zone,
  "assigned_email" text,
  "gift_code" text,
  "assigned_via" text,
  "redeemed_at" timestamp with time zone,
  "redeemed_parent_id" text,
  "redeemed_player_id" uuid,
  "expires_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "revoked_by" text,
  "revoke_reason" text,
  "notice_sent_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "referral_credits_kind_check" CHECK ("kind" IN ('referrer', 'referred')),
  CONSTRAINT "referral_credits_status_check" CHECK ("status" IN ('banked', 'pending_cap', 'assigned', 'redeemed', 'expired', 'revoked'))
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_credits_gift_code_unique" ON "referral_credits" ("gift_code");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_credits_referrer_once" ON "referral_credits" ("referred_coach_id") WHERE "kind" = 'referrer';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "referral_credits_referred_once" ON "referral_credits" ("referred_coach_id") WHERE "kind" = 'referred';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_credits_owner_status_idx" ON "referral_credits" ("owner_coach_id", "status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_credits_referred_idx" ON "referral_credits" ("referred_coach_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "need_applications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "post_id" uuid NOT NULL REFERENCES "board_posts"("id") ON DELETE CASCADE,
  "parent_id" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "need_applications_post_idx" ON "need_applications" ("post_id", "created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referral_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "event_type" text NOT NULL,
  "actor_type" text NOT NULL,
  "actor_id" text,
  "referrer_coach_id" text,
  "referred_coach_id" text,
  "credit_id" uuid,
  "need_id" uuid,
  "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_events_created_idx" ON "referral_events" ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_events_type_idx" ON "referral_events" ("event_type");--> statement-breakpoint
CREATE OR REPLACE FUNCTION referral_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'referral_events are immutable';
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS referral_events_no_update ON referral_events;--> statement-breakpoint
CREATE TRIGGER referral_events_no_update
  BEFORE UPDATE OR DELETE ON referral_events
  FOR EACH ROW EXECUTE FUNCTION referral_events_immutable();--> statement-breakpoint
CREATE OR REPLACE FUNCTION coaches_referral_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.referred_by_coach_id IS NOT NULL AND (
    NEW.referred_by_coach_id IS DISTINCT FROM OLD.referred_by_coach_id
    OR NEW.referral_source IS DISTINCT FROM OLD.referral_source
    OR NEW.referral_attributed_at IS DISTINCT FROM OLD.referral_attributed_at
    OR NEW.referral_landed_at IS DISTINCT FROM OLD.referral_landed_at
  ) THEN
    RAISE EXCEPTION 'coach referral attribution is immutable';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS coaches_referral_no_rewrite ON coaches;--> statement-breakpoint
CREATE TRIGGER coaches_referral_no_rewrite
  BEFORE UPDATE ON coaches
  FOR EACH ROW EXECUTE FUNCTION coaches_referral_immutable();
