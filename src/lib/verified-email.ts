/**
 * Defense in depth (Dec 8 audit, M7): signed-in users must have a verified primary email in
 * Clerk before they can use the signed-in areas. Clerk production has "Verify at sign-up" on,
 * so real users pass. viewer.emailVerified is read from Clerk's
 * primaryEmailAddress.verification.status === "verified". If Clerk cannot be reached it is
 * false, so protected data fails closed.
 */

export const VERIFY_EMAIL_PATH = "/verify-email";

/** Paths a signed-in user may open without a verified email: sign-in/up, setup, and the verify page. */
const EXEMPT_PREFIXES = [
  "/sign-in",
  "/sign-up",
  "/coach/sign-up",
  "/coach/signup",
  "/coach/apply",
  "/continue",
  VERIFY_EMAIL_PATH,
];

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

/**
 * True when this path is a signed-in area that needs a verified email: parent pages (including
 * creating and editing player profiles and the parent inbox), viewing player profiles, coach
 * search, coach messages, the coach profile, the Needs Board, and admin pages.
 * Public pages are never included.
 */
export function pathRequiresVerifiedEmail(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (EXEMPT_PREFIXES.some((prefix) => matchesPrefix(path, prefix))) return false;
  return (
    matchesPrefix(path, "/parent") ||
    matchesPrefix(path, "/players") ||
    matchesPrefix(path, "/coach") ||
    matchesPrefix(path, "/board") ||
    matchesPrefix(path, "/admin")
  );
}
