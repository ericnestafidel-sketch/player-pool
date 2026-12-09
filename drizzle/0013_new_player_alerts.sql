ALTER TABLE "coaches" ADD COLUMN "new_player_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "coaches" ADD COLUMN "alert_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "coaches_alert_token_unique" ON "coaches" USING btree ("alert_token");