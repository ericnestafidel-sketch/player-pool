-- Reverse 0033. Drops the flag only. Waitlist rows stay in place.
ALTER TABLE "metro_requests" DROP COLUMN IF EXISTS "misrouted";
