/**
 * One passwordless route: Clerk email-link sign-in (magic link).
 * The app already serves Clerk on /sign-in/[[...sign-in]] and /sign-up/[[...sign-up]],
 * which receive Clerk's email-link verification steps. No social login is added here.
 *
 * Dashboard setting that must be enabled (Player Pool does not turn this on itself):
 * Clerk Dashboard → Configure → User & authentication → Email, phone, username
 * → Email address enabled → turn ON "Email verification link" (email link / magic link)
 * as a sign-in factor.
 * Do not enable a new social connection (Google or any other) for this test.
 */
export const CLERK_EMAIL_LINK_DASHBOARD_SETTING =
  "Clerk Dashboard → Configure → User & authentication → Email → enable Email verification link (email link sign-in). Do not enable a social login.";

export const CLERK_EMAIL_LINK_PATHS = ["/sign-in", "/sign-up", "/coach/apply"] as const;
