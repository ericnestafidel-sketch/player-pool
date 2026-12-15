ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "proof_platform" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "proof_team_id" text;
--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN IF NOT EXISTS "verify_by_email" boolean DEFAULT false NOT NULL;
