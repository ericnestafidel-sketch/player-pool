export type AccountRole = "parent" | "coach" | "admin";

export type AccountEmailClaim = "ready" | "insert" | "relink" | "blocked";

/** Clerk may change capitalization. Account emails are stored and compared in lowercase. */
export function normalizeAccountEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * How to attach this Clerk user to an existing account email.
 * `relink` means the same mailbox already belongs to a different Clerk id
 * (a new Clerk user, or the same address with different capitalization).
 * Relink only when that existing account has the same role and this id has no row yet,
 * so player profiles and coach applications stay with the person.
 */
export function planAccountEmailClaim(input: {
  userId: string;
  intendedRole: "parent" | "coach";
  byIdRole: AccountRole | null;
  emailOwnerId: string | null;
  emailOwnerRole: AccountRole | null;
}): AccountEmailClaim {
  if (input.emailOwnerId && input.emailOwnerId !== input.userId) {
    if (!input.byIdRole && input.emailOwnerRole === input.intendedRole) return "relink";
    return "blocked";
  }
  if (input.byIdRole === input.intendedRole) return "ready";
  if (input.byIdRole) return "blocked";
  return "insert";
}
