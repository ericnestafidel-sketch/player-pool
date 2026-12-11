-- Remember which close date already got the "still need players?" email.
ALTER TABLE "board_posts" ADD COLUMN IF NOT EXISTS "expiry_reminded_closes_on" date;--> statement-breakpoint
-- Account emails match regardless of capitalization. Keep the oldest row when two
-- accounts share an address ignoring case, and park the later address.
WITH ranked AS (
  SELECT id,
         lower(email) AS normalized,
         row_number() OVER (PARTITION BY lower(email) ORDER BY created_at ASC, id ASC) AS n
  FROM users
)
UPDATE users AS u
SET email = CASE
  WHEN r.n = 1 THEN r.normalized
  ELSE r.normalized || '.dup.' || u.id
END
FROM ranked AS r
WHERE u.id = r.id
  AND (u.email <> r.normalized OR r.n > 1);--> statement-breakpoint
DROP INDEX IF EXISTS "users_email_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" (lower("email"));
