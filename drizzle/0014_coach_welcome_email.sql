ALTER TABLE "coaches" ADD COLUMN "welcome_emailed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "coaches" SET "welcome_emailed_at" = now() WHERE "status" = 'approved';
