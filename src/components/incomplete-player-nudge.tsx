import { connection } from "next/server";
import { IncompletePlayerNudgeBanner } from "@/components/incomplete-player-nudge-banner";
import { parentNeedsPlayer } from "@/lib/parent-nudge";
import { LAUNCH_FREE_SEASON_SPOTS } from "@/lib/pricing";
import { playerSignupStatus } from "@/lib/signup-access";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";
import { getRequestViewer } from "@/lib/viewer";

/** In-app banner for signed-in parents who have not listed a player yet. */
export async function IncompletePlayerNudge() {
  await connection();
  const viewer = await getRequestViewer();
  if (!(await parentNeedsPlayer(viewer))) return null;
  const signupStatus = await playerSignupStatus();
  if (signupStatus !== "open") return null;
  const spotsLeft = await freeSeasonSpotsRemaining();
  return <IncompletePlayerNudgeBanner spotsLeft={spotsLeft} cap={LAUNCH_FREE_SEASON_SPOTS} />;
}
