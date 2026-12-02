import { getDb } from "@/db";
import { countParentPlayers } from "@/lib/player-store";
import { playerSignupStatus } from "@/lib/signup-access";
import type { Viewer } from "@/lib/viewer";

/** Default landing after a parent signs in or signs up with no player yet. */
export const ADD_PLAYER_PATH = "/parent/player/new";

/**
 * Route a signed-in parent with no players to the add-player form after
 * sign-in or sign-up. Leaves explicit deep links (inbox, board, and so on)
 * alone. Never applies to coaches or admins.
 */
export function addPlayerRedirect(
  role: Viewer["role"],
  playerCount: number,
  destination?: string | null,
): string | null {
  if (role !== "parent") return null;
  if (playerCount !== 0) return null;
  if (!destination || destination === "/parent" || destination === "/continue") {
    return ADD_PLAYER_PATH;
  }
  return null;
}

/** True only for a non-admin parent who has zero non-deleted player profiles. */
export async function parentNeedsPlayer(viewer: Viewer | null): Promise<boolean> {
  if (!viewer || viewer.role !== "parent") return false;
  if (!getDb()) return false;
  return (await countParentPlayers(viewer.userId)) === 0;
}

export async function parentPostAuthPath(
  viewer: Viewer,
  destination?: string | null,
): Promise<string | null> {
  if (!(await parentNeedsPlayer(viewer))) return null;
  if ((await playerSignupStatus()) !== "open") return null;
  return addPlayerRedirect(viewer.role, 0, destination);
}
