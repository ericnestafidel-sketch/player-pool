/** Coach Clerk email-code help. No email address is stored here. */

export const COACH_TEAM_WEBSITE_OPTIONAL = "Team website link is optional (asked in step 2).";

export const COACH_SIGNUP_CODE_STAY = "Enter the 6-digit code we emailed you. Stay on this page.";

export const COACH_SIGNUP_CODE_HELP =
  "Codes can take a minute. Check Spam or Bulk, especially Yahoo, AOL, or school email.";

export const COACH_SIGNUP_EMAIL_LINK_RECOVERY =
  "That email used a verification link. Stay on this page and enter the 6-digit code we emailed you.";

export const COACH_SIGNUP_RATE_LIMIT =
  "Too many code requests. Wait about 15 minutes, then try once more.";

export const COACH_SIGNUP_RATE_LIMIT_GOOGLE =
  "Too many code requests. Wait about 15 minutes, then try once more. Or use Continue with Google.";

export function coachSignupRateLimitMessage(googleShown: boolean): string {
  return googleShown ? COACH_SIGNUP_RATE_LIMIT_GOOGLE : COACH_SIGNUP_RATE_LIMIT;
}

export function isClerkRateLimitMessage(value: string | null | undefined): boolean {
  const text = (value ?? "").trim();
  if (!text) return false;
  return /too many(?:\s+\w+){0,4}\s+(?:code|request)|rate[\s-]?limit|too_many_requests|\b429\b/i.test(text);
}

export function isCoachEmailCodeStep(pathname: string, pageText = ""): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path.includes("/verify-email-address") || /\/verify(?:-|$)/.test(path)) return true;
  return /verify your email|verification code|enter(?: the)?(?: 6-digit)? code/i.test(pageText);
}

export function pageShowsGoogleSignIn(root: { textContent?: string | null; querySelector?: (selector: string) => unknown } | null): boolean {
  if (!root) return false;
  const text = root.textContent ?? "";
  if (/continue with google/i.test(text)) return true;
  if (typeof root.querySelector !== "function") return false;
  return Boolean(
    root.querySelector(
      '[data-provider="google"], .cl-socialButtonsIconButton__google, .cl-socialButtonsBlockButton__google, button[aria-label*="Google" i]',
    ),
  );
}
