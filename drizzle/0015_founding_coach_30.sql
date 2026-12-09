UPDATE "coaches" AS c
SET "founding_coach" = true,
    "founding_number" = base.max_number + ranked.rn
FROM (
  SELECT "user_id", row_number() OVER (ORDER BY "approved_at" ASC NULLS LAST, "created_at" ASC) AS rn
  FROM "coaches"
  WHERE "status" = 'approved' AND "founding_coach" = false AND "founding_number" IS NULL
) AS ranked,
(
  SELECT coalesce(max("founding_number"), 0) AS max_number,
         count(*) FILTER (WHERE "founding_coach") AS badge_count
  FROM "coaches"
) AS base
WHERE c."user_id" = ranked."user_id" AND base.badge_count + ranked.rn <= 30;
