/** Clerk email codes are 6 digits. Autofill and paste can include spaces or extra text. */
export function normalizeSignupVerificationCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\D/g, "").slice(0, 6);
}

export function signupVerificationCodeReady(value: unknown): boolean {
  return normalizeSignupVerificationCode(value).length === 6;
}
