import { and, eq, isNull } from "drizzle-orm";
import { coaches, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS } from "@/lib/coach-options";
import {
  PICKUP_EVENT,
  pickupAlertCopy,
  pickupFitsPlayer,
} from "@/lib/cooperstown-pickup";
import { findCounty } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  isAlertToken,
  sendCoachEmail,
  unsubscribePath,
} from "@/lib/new-player-alert";
import { listingOpenForCoaches } from "@/lib/player-access";

function allowed(values: readonly string[], list: readonly string[]): string[] {
  return values.filter((value) => list.includes(value));
}

/**
 * Email the approved Cooperstown Pickup coach when a fitting pickup listing is published.
 * The email has age, position, level, and county/state only. No child's name or parent contact.
 */
export async function notifyPickupCoachOfListing(playerId: string): Promise<{ sent: number }> {
  try {
    return await notify(playerId);
  } catch (error) {
    console.error("Could not send Cooperstown Pickup alert", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

async function notify(playerId: string): Promise<{ sent: number }> {
  const db = getDb();
  if (!db) return { sent: 0 };
  const [player] = await db
    .select({
      id: players.id,
      parentId: players.parentId,
      ageGroup: players.ageGroup,
      positions: players.positions,
      skillLevels: players.skillLevels,
      state: players.state,
      county: players.county,
      pickupEvent: players.pickupEvent,
      paused: players.paused,
      adminTest: players.adminTest,
      deletedAt: players.deletedAt,
      status: players.status,
    })
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);
  if (!player || player.adminTest || player.paused) return { sent: 0 };
  if (!pickupFitsPlayer(player)) return { sent: 0 };
  if (!(await listingOpenForCoaches(player))) return { sent: 0 };

  const [coach] = await db
    .select({
      coachId: coaches.userId,
      email: users.email,
      status: coaches.status,
      newPlayerAlerts: coaches.newPlayerAlerts,
      alertToken: coaches.alertToken,
      pickupCoach: coaches.pickupCoach,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(and(eq(coaches.pickupCoach, true), eq(coaches.status, "approved")))
    .limit(1);
  if (!coach || !coach.newPlayerAlerts || !coach.email) return { sent: 0 };
  if (!isAlertToken(coach.alertToken)) return { sent: 0 };

  const county = findCounty(player.state, player.county);
  const origin = siteOrigin();
  const playerLink = absoluteUrl(`/players/${player.id}`, origin) ?? `${origin}/players/${player.id}`;
  const unsubscribeUrl =
    absoluteUrl(unsubscribePath(coach.alertToken), origin) ?? `${origin}${unsubscribePath(coach.alertToken)}`;
  const copy = pickupAlertCopy({
    ageGroup: player.ageGroup,
    positions: allowed(player.positions, BASEBALL_POSITIONS),
    skillLevels: allowed(player.skillLevels, BASEBALL_LEVELS),
    county: county?.name ?? player.county,
    state: county?.state ?? player.state,
    playerLink,
    unsubscribeUrl,
  });
  const sent = await sendCoachEmail(coach.email, copy, unsubscribeUrl);
  return { sent: sent ? 1 : 0 };
}

export { PICKUP_EVENT };
