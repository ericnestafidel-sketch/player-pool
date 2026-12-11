import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";
import { isPlayerId } from "@/lib/player-access";

export type AdminGate =
  | { ok: true }
  | { ok: false; redirectTo: "/sign-in" | typeof VERIFY_EMAIL_PATH | "/" };

/**
 * Same checks as the admin queue: a signed-in admin with a verified email,
 * or a verified account Clerk already marks as admin.
 */
export function adminGate(
  viewer: { role: string | null; emailVerified: boolean } | null,
  clerkAdmin: boolean,
): AdminGate {
  if (!viewer) return { ok: false, redirectTo: "/sign-in" };
  if (!viewer.emailVerified) return { ok: false, redirectTo: VERIFY_EMAIL_PATH };
  if (viewer.role === "admin" || clerkAdmin) return { ok: true };
  return { ok: false, redirectTo: "/" };
}

export type AdminPlayerDeleteIntent =
  | { action: "reject" }
  | { action: "confirm"; playerId: string }
  | { action: "delete"; playerId: string };

/**
 * A delete only runs after the admin confirms. The first submit (or a bare id)
 * sends them to the confirmation step. Anything that is not a player id is rejected.
 */
export function adminPlayerDeleteIntent(input: { playerId: string; confirm: string }): AdminPlayerDeleteIntent {
  const playerId = input.playerId.trim();
  if (!isPlayerId(playerId)) return { action: "reject" };
  if (input.confirm.trim() !== "yes") return { action: "confirm", playerId };
  return { action: "delete", playerId };
}
