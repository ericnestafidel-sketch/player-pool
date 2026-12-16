ALTER TABLE "parents" ADD COLUMN IF NOT EXISTS "need_alerts" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN IF NOT EXISTS "alert_token" uuid DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parents_alert_token_unique" ON "parents" USING btree ("alert_token");
