CREATE TABLE IF NOT EXISTS "coach_approval_logs" (
  "coach_id" text PRIMARY KEY NOT NULL REFERENCES "coaches"("user_id") ON DELETE cascade,
  "coach_name" text DEFAULT 'unknown' NOT NULL,
  "team_name" text DEFAULT 'unknown' NOT NULL,
  "county" text DEFAULT 'unknown' NOT NULL,
  "state" text DEFAULT 'unknown' NOT NULL,
  "email" text DEFAULT 'unknown' NOT NULL,
  "approved_at" timestamp with time zone,
  "approved_by" text,
  "checked_facebook" boolean DEFAULT false NOT NULL,
  "checked_online" boolean DEFAULT false NOT NULL,
  "checked_team_website" boolean DEFAULT false NOT NULL,
  "checked_google" boolean DEFAULT false NOT NULL,
  "source_links" text DEFAULT 'unknown' NOT NULL,
  "result_notes" text DEFAULT 'unknown' NOT NULL,
  "reference_contacted" text DEFAULT 'unknown' NOT NULL,
  "reference_reply" text DEFAULT 'unknown' NOT NULL,
  "recheck_date" date,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "affiliate_agreements" (
  "source" text PRIMARY KEY NOT NULL,
  "signed_at" timestamp with time zone NOT NULL,
  "signed_by" text NOT NULL,
  "note" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO "coach_approval_logs" (
  "coach_id",
  "coach_name",
  "team_name",
  "county",
  "state",
  "email",
  "approved_at",
  "approved_by",
  "source_links",
  "result_notes",
  "reference_contacted",
  "reference_reply"
)
SELECT
  c."user_id",
  COALESCE(NULLIF(trim(c."full_name"), ''), 'unknown'),
  COALESCE(NULLIF(trim(c."team_name"), ''), 'unknown'),
  COALESCE(NULLIF(trim(c."county"), ''), 'unknown'),
  COALESCE(NULLIF(trim(c."state"), ''), 'unknown'),
  COALESCE(NULLIF(trim(u."email"), ''), 'unknown'),
  c."approved_at",
  c."approved_by",
  COALESCE(NULLIF(trim(c."verify_url"), ''), 'unknown'),
  'unknown',
  'unknown',
  'unknown'
FROM "coaches" c
LEFT JOIN "users" u ON u."id" = c."user_id"
WHERE c."status" = 'approved'
ON CONFLICT ("coach_id") DO NOTHING;
--> statement-breakpoint
UPDATE "referral_credits"
SET "expires_at" = NULL
WHERE "status" IN ('banked', 'pending_cap', 'assigned');
