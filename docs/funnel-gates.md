# Signup funnel gates (December 15, 2026)

These are notes for a later decision. Nothing in the app enforces them, and nothing runs on a schedule.

## Judging floor

Do not judge, kill, or scale the funnel before **50 starts or 2 weeks**, whichever is later. The admin funnel page shows the completion rate from anonymous parent and coach counts. TEST profiles are excluded and never count toward the free 100.

Parent activation is a visible listing. Coach activation is the first search after hand approval. Account creation is not activation.

From January 2, 2027, `draft_start` and coach starts count once per anonymous `pp_funnel` session. Counts before that date can be inflated.

## January ads

Do not approve the **$300 January** ad spend until the completion rate is known from 50 or more starts and no step is broken.

## What is not automated

Mystery shopping, funnel reports, and the December 21 check run when someone asks. There is no cron for them.

The one rescue email for an unfinished sign-up is sent from the admin funnel page, only after a logged opt-in, and at most once. Unsubscribe stops it.
