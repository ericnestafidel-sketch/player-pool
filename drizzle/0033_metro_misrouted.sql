-- Mark in-state waitlist rows so they stay stored but do not count.
-- Reverse with drizzle/0033_metro_misrouted.down.sql (DROP COLUMN).
ALTER TABLE "metro_requests" ADD COLUMN IF NOT EXISTS "misrouted" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "metro_requests"
SET "misrouted" = true
WHERE "metro_key" LIKE '%|IN'
   OR "metro_key" LIKE '%|IL'
   OR "metro_key" LIKE '%|OH';
