/** Clerk email codes are 6 digits. Autofill and paste can include spaces or extra text. */
export function normalizeSignupVerificationCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\D/g, "").slice(0, 6);
}

export function signupVerificationCodeReady(value: unknown): boolean {
  return normalizeSignupVerificationCode(value).length === 6;
}

/** Matches Clerk's prebuilt 30-second wait before another verification email. */
export const SIGNUP_CODE_RESEND_COOLDOWN_MS = 30_000;

export function signupCodeResendWaitMs(
  sentAt: number,
  now = Date.now(),
  cooldownMs = SIGNUP_CODE_RESEND_COOLDOWN_MS,
): number {
  if (!Number.isFinite(sentAt) || sentAt <= 0) return 0;
  return Math.max(0, cooldownMs - (now - sentAt));
}

export function signupCodeResendReady(
  sentAt: number,
  now = Date.now(),
  cooldownMs = SIGNUP_CODE_RESEND_COOLDOWN_MS,
): boolean {
  return signupCodeResendWaitMs(sentAt, now, cooldownMs) === 0;
}

export function signupCodeResendWaitSeconds(
  sentAt: number,
  now = Date.now(),
  cooldownMs = SIGNUP_CODE_RESEND_COOLDOWN_MS,
): number {
  return Math.ceil(signupCodeResendWaitMs(sentAt, now, cooldownMs) / 1000);
}
