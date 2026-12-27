/** Resume and recovery copy for `/sign-up/verify`. Parent sign-up uses a 6-digit email code. */

export const PARENT_SIGNUP_VERIFY_FINISHING = "Finishing your listing…";

export const PARENT_SIGNUP_VERIFY_RECOVERY =
  "This sign-up could not finish in this browser. Return to sign-up and enter the 6-digit code from your email.";

export const PARENT_SIGNUP_VERIFY_OTHER_DEVICE =
  "This email was verified on another device. Return to the browser where you started sign-up and enter the 6-digit code.";

export const PARENT_SIGNUP_VERIFY_EXPIRED =
  "That verification link expired. Return to sign-up and request a fresh 6-digit code.";

export function parentSignupResumeHref(token: string): string {
  const trimmed = token.trim();
  return trimmed ? `/sign-up?draft=${encodeURIComponent(trimmed)}` : "/sign-up";
}

export function parentSignupHasEmailLinkStatus(search: string): boolean {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return Boolean(params.get("__clerk_status"));
}

export function parentSignupEmailLinkRecovery(status: string | null): string {
  if (status === "client_mismatch") return PARENT_SIGNUP_VERIFY_OTHER_DEVICE;
  if (status === "expired") return PARENT_SIGNUP_VERIFY_EXPIRED;
  return PARENT_SIGNUP_VERIFY_RECOVERY;
}
