/** The first approved coaches get a Founding Coach badge and a founding number. */
export const FOUNDING_COACH_LIMIT = 30;

/** Display name written when Clerk deletes an account that a safety report must keep. */
export const DELETED_ACCOUNT_DISPLAY_NAME = "Deleted account";

const DELETED_EMAIL_DOMAIN = "deleted.invalid";

export function deletedAccountPlaceholderEmail(userId: string): string {
  return "deleted-" + userId + "@" + DELETED_EMAIL_DOMAIN;
}

/**
 * True when Clerk deleted the account and Player Pool blanked the leftover row.
 * A live coach is never treated as deleted from the display name alone unless
 * the stored name is the blanked placeholder or the email is the deleted placeholder.
 */
export function isBlankedCoachAccount(input: {
  userId: string;
  fullName: string | null | undefined;
  email: string | null | undefined;
}): boolean {
  if ((input.fullName ?? "").trim() === DELETED_ACCOUNT_DISPLAY_NAME) return true;
  return (input.email ?? "").trim() === deletedAccountPlaceholderEmail(input.userId);
}

/**
 * Next founding number from live coaches only. Blanked / Clerk-deleted coaches
 * are ignored so they cannot hold a number or a spot. Real coaches are not
 * renumbered: the next number is one past the highest live number.
 */
export function nextFoundingNumber(input: {
  liveFoundingCount: number;
  liveMaxFoundingNumber: number;
}): number | null {
  const count = Number.isFinite(input.liveFoundingCount) ? Math.max(0, Math.floor(input.liveFoundingCount)) : 0;
  const max = Number.isFinite(input.liveMaxFoundingNumber) ? Math.max(0, Math.floor(input.liveMaxFoundingNumber)) : 0;
  if (count >= FOUNDING_COACH_LIMIT) return null;
  return max + 1;
}
