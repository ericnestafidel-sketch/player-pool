import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { boardPosts, coaches, funnelEvents, parents, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { indianaToday, needStillOpen } from "@/lib/board-rules";
import {
  PICKUP_EVENT,
  PICKUP_FUNNEL_STEP,
  PICKUP_REF,
  PICKUP_SPOTS,
  pickupSpotsLeft,
} from "@/lib/cooperstown-pickup";

export type PickupNeedSpots = {
  id: string;
  playersNeeded: number;
  spotsFilled: number;
  spotsLeft: number;
};

export async function loadOpenPickupNeed(): Promise<PickupNeedSpots | null> {
  const db = getDb();
  if (!db) return null;
  const today = indianaToday(new Date());
  const [row] = await db
    .select({
      id: boardPosts.id,
      playersNeeded: boardPosts.playersNeeded,
      spotsFilled: boardPosts.spotsFilled,
      closesOn: boardPosts.closesOn,
      endsOn: boardPosts.endsOn,
      closedAt: boardPosts.closedAt,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
      coachStatus: coaches.status,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(
      and(
        eq(boardPosts.pickupEvent, PICKUP_EVENT),
        isNull(boardPosts.closedAt),
        isNull(boardPosts.hiddenAt),
        isNull(boardPosts.removedAt),
        eq(coaches.status, "approved"),
      ),
    )
    .orderBy(desc(boardPosts.createdAt))
    .limit(1);
  if (!row) return null;
  if (!needStillOpen(row.closesOn, row.endsOn, new Date()) || row.closesOn < today) return null;
  return {
    id: row.id,
    playersNeeded: row.playersNeeded,
    spotsFilled: row.spotsFilled,
    spotsLeft: pickupSpotsLeft(row),
  };
}

export async function livePickupSpotsLeft(): Promise<number> {
  const need = await loadOpenPickupNeed();
  return need ? need.spotsLeft : PICKUP_SPOTS;
}

export async function viewerIsPickupCoach(userId: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const [row] = await db
    .select({ pickupCoach: coaches.pickupCoach })
    .from(coaches)
    .where(eq(coaches.userId, userId))
    .limit(1);
  return Boolean(row?.pickupCoach);
}

export type PickupAdminCounts = {
  coachApplies: number;
  signupStarts: number;
  publishedListings: number;
  spotsTotal: number;
  spotsFilled: number;
  spotsLeft: number;
};

export async function loadPickupAdminCounts(): Promise<PickupAdminCounts> {
  const empty: PickupAdminCounts = {
    coachApplies: 0,
    signupStarts: 0,
    publishedListings: 0,
    spotsTotal: PICKUP_SPOTS,
    spotsFilled: 0,
    spotsLeft: PICKUP_SPOTS,
  };
  const db = getDb();
  if (!db) return empty;
  const [coachRow] = await db
    .select({ total: count() })
    .from(coaches)
    .where(eq(coaches.pickupCoach, true));
  const [funnelRow] = await db
    .select({ total: count() })
    .from(funnelEvents)
    .where(
      and(
        eq(funnelEvents.audience, "parent"),
        eq(funnelEvents.event, "start"),
        eq(funnelEvents.step, PICKUP_FUNNEL_STEP),
        eq(funnelEvents.isTest, false),
      ),
    );
  const [startRow] = await db
    .select({ total: count() })
    .from(parents)
    .where(eq(parents.signupSource, PICKUP_REF));
  const [listingRow] = await db
    .select({ total: count() })
    .from(players)
    .innerJoin(users, eq(users.id, players.parentId))
    .where(
      and(
        eq(players.pickupEvent, PICKUP_EVENT),
        isNull(players.deletedAt),
        eq(players.adminTest, false),
        sql`${users.role} <> 'admin'`,
      ),
    );
  const need = await loadOpenPickupNeed();
  return {
    coachApplies: Number(coachRow?.total ?? 0),
    signupStarts: Math.max(Number(funnelRow?.total ?? 0), Number(startRow?.total ?? 0)),
    publishedListings: Number(listingRow?.total ?? 0),
    spotsTotal: need?.playersNeeded ?? PICKUP_SPOTS,
    spotsFilled: need?.spotsFilled ?? 0,
    spotsLeft: need?.spotsLeft ?? PICKUP_SPOTS,
  };
}

export async function updatePickupSpotsFilled(input: {
  needId: string;
  spotsFilled: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const filled = Math.trunc(input.spotsFilled);
  if (!Number.isInteger(filled) || filled < 0 || filled > 99) {
    return { ok: false, error: "Enter filled spots as a whole number from 0 to 99." };
  }
  const [updated] = await db
    .update(boardPosts)
    .set({ spotsFilled: filled, updatedAt: new Date() })
    .where(and(eq(boardPosts.id, input.needId), eq(boardPosts.pickupEvent, PICKUP_EVENT)))
    .returning({ id: boardPosts.id });
  if (!updated) return { ok: false, error: "That Cooperstown Pickup Need is not available." };
  return { ok: true };
}
