ALTER TABLE "players" ALTER COLUMN "birth_year" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "looking_for" text;
