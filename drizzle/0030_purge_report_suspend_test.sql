-- One-time purge of leftover TEST rows from a live Report-suspend check.
-- Hard-coded IDs only. This is not a general way to delete safety reports.
-- Safety reports stay on the 5-year retention path. A second run is a no-op.
--
-- Report:  d3cd5c97-a421-4f9f-a67e-43813a8ca836
-- Coach:   user_3NuG9GXvjYCDEmLnLQ190hKGSWd
-- Parent:  user_3NuGAH3YMWN5ipLX6KjrShfDY7z

DO $$
DECLARE
  test_coach constant text := 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd';
  test_parent constant text := 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z';
BEGIN
  IF EXISTS (
    SELECT 1
    FROM coaches c
    JOIN users u ON u.id = c.user_id
    WHERE c.user_id = test_coach
      AND c.full_name <> 'Deleted account'
      AND u.email <> ('deleted-' || test_coach || '@deleted.invalid')
  ) THEN
    RAISE EXCEPTION '0030 refused: coach % is not a blanked deleted account', test_coach;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM parents p
    JOIN users u ON u.id = p.user_id
    WHERE p.user_id = test_parent
      AND p.display_name <> 'Deleted account'
      AND u.email <> ('deleted-' || test_parent || '@deleted.invalid')
  ) THEN
    RAISE EXCEPTION '0030 refused: parent % is not a blanked deleted account', test_parent;
  END IF;
END $$;
--> statement-breakpoint
DELETE FROM "reports"
WHERE "id" = 'd3cd5c97-a421-4f9f-a67e-43813a8ca836'
  AND "coach_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd'
  AND "reporter_parent_id" = 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z';
--> statement-breakpoint
DELETE FROM "thread_reports"
WHERE "reporter_id" IN (
  'user_3NuG9GXvjYCDEmLnLQ190hKGSWd',
  'user_3NuGAH3YMWN5ipLX6KjrShfDY7z'
);
--> statement-breakpoint
DELETE FROM "board_reports"
WHERE "reporter_id" IN (
  'user_3NuG9GXvjYCDEmLnLQ190hKGSWd',
  'user_3NuGAH3YMWN5ipLX6KjrShfDY7z'
);
--> statement-breakpoint
DELETE FROM "profile_views"
WHERE "coach_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd';
--> statement-breakpoint
DELETE FROM "contact_requests"
WHERE "coach_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd';
--> statement-breakpoint
DELETE FROM "subscriptions"
WHERE "parent_id" = 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z';
--> statement-breakpoint
DELETE FROM "need_applications"
WHERE "parent_id" = 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z';
--> statement-breakpoint
DELETE FROM "coach_approval_logs"
WHERE "coach_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd';
--> statement-breakpoint
DELETE FROM "coaches"
WHERE "user_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd';
--> statement-breakpoint
DELETE FROM "parents"
WHERE "user_id" = 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z';
--> statement-breakpoint
DELETE FROM "users"
WHERE "id" IN (
  'user_3NuG9GXvjYCDEmLnLQ190hKGSWd',
  'user_3NuGAH3YMWN5ipLX6KjrShfDY7z'
);
