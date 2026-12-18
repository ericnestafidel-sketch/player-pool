import { and, eq, gt, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { blocks, boardPosts, coaches, needAlerts, parents, players, subscriptions, users } from "@/db/schema";
import { getDb } from "@/db";
import { findCounty } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  newPlayerAlertCopy,
  openNeedMatchesPlayer,
  playerCanTriggerNewPlayerAlert,
  sendCoachEmail,
  unsubscribePath,
  PLAYER_ALERT_MAX_RECIPIENTS,
  PLAYER_ALERT_PER_COACH_DAILY,
  PLAYER_ALERT_PER_PARENT_DAILY,
  type NewPlayerAlertNeed,
} from "@/lib/new-player-alert";
import { isPlayerId, paidListingEnforced } from "@/lib/player-access";
import {
  decideParentNeedAlerts,
  needVisibleOnBoard,
  notifyParentsOfOpenNeed,
  playerVisibleForNeedAlert,
  type ParentNeedPlayer,
} from "@/lib/parent-need-alert";
import { consumeRateLimits } from "@/lib/rate-limit";

/** Exact body.confirm value required before any retro email is sent. */
export const PLAYER_ALERT_RETRO_CONFIRM = "SEND_RETRO_MATCH_ALERTS";

/** Coach retro emails cover players created inside this many days, unless a player number is named. */
export const PLAYER_ALERT_RETRO_DEFAULT_DAYS = 7;

const PLAYER_ALERT_RETRO_MAX_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RetroRunInput = {
  needId: string;
  dryRun: boolean;
  sinceDays: number;
  playerNumber?: number;
};

export type RetroPublicBody =
  | {
      ok: true;
      dryRun: true;
      needId: string;
      matchedPlayersCount: number;
      coachWouldReceive: boolean;
      parentWouldReceive: boolean;
    }
  | {
      ok: true;
      dryRun: false;
      needId: string;
      parentSent: number;
      coachSent: number;
    };

export type RetroRunResult = RetroPublicBody | { ok: false; error: string };

export type RetroPlanPlayer = ParentNeedPlayer & {
  id: string;
  publicNumber: number;
  status: string;
  createdAt: Date;
  /** True when this player's parent has blocked the Need's coach. */
  blocked: boolean;
  email: string | null;
  needAlerts: boolean;
  alreadySent: boolean;
};

export type RetroPlanNeed = {
  id: string;
  coachId: string;
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  state: string;
  county: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  closedAt: Date | null;
  hiddenAt: Date | null;
  removedAt: Date | null;
  coachStatus: "pending" | "approved" | "denied" | "suspended";
  coachState: string;
  coachCounty: string;
  coachEmail: string | null;
  coachAlerts: boolean;
};

export type RetroPlan = {
  matchedPlayersCount: number;
  coachWouldReceive: boolean;
  parentWouldReceive: boolean;
  /** Internal. Never copied onto the HTTP body. */
  matchedPlayerIds: string[];
  /** Internal. Never copied onto the HTTP body. */
  coachPlayerIds: string[];
};

/**
 * Counts only. A player matches on age group, a shared position ("Utility" on either side
 * matches any non-empty position list), skill level when the Need lists
 * one, and county centers within NEARBY_MILES. TEST, paused, deleted, and closed listings are
 * left out. parentWouldReceive is true only when at least one matching parent would actually be
 * emailed. Coach emails are limited to players created in the last sinceDays. Naming playerNumber
 * sends the coach alert for that player only, and does not apply the day window. Parent alerts
 * still cover every matching player.
 */
export function planPlayerAlertRetro(input: {
  need: RetroPlanNeed;
  players: readonly RetroPlanPlayer[];
  now?: Date;
  sinceDays?: number;
  playerNumber?: number;
}): RetroPlan {
  const now = input.now ?? new Date();
  const sinceDays = input.sinceDays ?? PLAYER_ALERT_RETRO_DEFAULT_DAYS;
  const empty: RetroPlan = {
    matchedPlayersCount: 0,
    coachWouldReceive: false,
    parentWouldReceive: false,
    matchedPlayerIds: [],
    coachPlayerIds: [],
  };
  const need: NewPlayerAlertNeed = {
    coachId: input.need.coachId,
    ageGroup: input.need.ageGroup,
    positions: input.need.positions,
    skillLevels: input.need.skillLevels,
    state: input.need.state,
    county: input.need.county,
    closedAt: input.need.closedAt,
    hiddenAt: input.need.hiddenAt,
    removedAt: input.need.removedAt,
    closesOn: input.need.closesOn,
    endsOn: input.need.endsOn,
  };
  const coach = {
    userId: input.need.coachId,
    state: input.need.coachState,
    county: input.need.coachCounty,
    status: input.need.coachStatus,
  };
  if (!needVisibleOnBoard({ ...need, coachStatus: coach.status }, now)) return empty;
  const named = input.playerNumber;
  const pool = input.players.filter(
    (player) => playerVisibleForNeedAlert(player) && openNeedMatchesPlayer(player, need, coach, now),
  );
  const coachPool = named === undefined ? pool : pool.filter((player) => player.publicNumber === named);
  const parentsById = new Map<string, RetroPlanPlayer>();
  for (const player of pool) {
    if (!parentsById.has(player.parentId)) parentsById.set(player.parentId, player);
  }
  const decisions = decideParentNeedAlerts({
    need,
    coach,
    players: pool,
    parents: [...parentsById.values()].map((player) => ({
      parentId: player.parentId,
      email: player.email,
      needAlerts: player.needAlerts,
      alreadySent: player.alreadySent,
    })),
    now,
  });
  const windowStart = now.getTime() - sinceDays * DAY_MS;
  const coachEligible =
    input.need.coachStatus === "approved" && input.need.coachAlerts && Boolean(input.need.coachEmail?.trim());
  const coachPlayers = coachEligible
    ? coachPool.filter((player) => {
        if (player.parentId === input.need.coachId || player.blocked) return false;
        if (!playerCanTriggerNewPlayerAlert(player)) return false;
        if (named !== undefined) return true;
        return player.createdAt.getTime() >= windowStart;
      })
    : [];
  return {
    matchedPlayersCount: pool.length,
    coachWouldReceive: coachPlayers.length > 0,
    parentWouldReceive: decisions.some((decision) => decision.deliver),
    matchedPlayerIds: pool.map((player) => player.id),
    coachPlayerIds: coachPlayers.slice(0, PLAYER_ALERT_MAX_RECIPIENTS).map((player) => player.id),
  };
}

/** The HTTP body. Counts, booleans, and the Need id the caller sent. Nothing else. */
export function toRetroHttpBody(result: RetroPublicBody): RetroPublicBody {
  if (result.dryRun) {
    return {
      ok: true,
      dryRun: true,
      needId: result.needId,
      matchedPlayersCount: result.matchedPlayersCount,
      coachWouldReceive: result.coachWouldReceive,
      parentWouldReceive: result.parentWouldReceive,
    };
  }
  return {
    ok: true,
    dryRun: false,
    needId: result.needId,
    parentSent: result.parentSent,
    coachSent: result.coachSent,
  };
}

function wholeNumber(value: unknown, min: number, max: number): number | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) return null;
  return value;
}

export function parseRetroBody(
  body: Record<string, unknown>,
): ({ ok: true } & RetroRunInput) | { ok: false; error: string } {
  const needId = typeof body.needId === "string" ? body.needId.trim() : "";
  if (!isPlayerId(needId)) return { ok: false, error: "Name the Need id." };
  const sinceDays = wholeNumber(body.sinceDays, 1, PLAYER_ALERT_RETRO_MAX_DAYS);
  if (sinceDays === null) {
    return { ok: false, error: `sinceDays must be a whole number from 1 to ${PLAYER_ALERT_RETRO_MAX_DAYS}.` };
  }
  const playerNumber = wholeNumber(body.playerNumber, 1, 1_000_000);
  if (playerNumber === null) return { ok: false, error: "playerNumber must be a whole number." };
  return {
    ok: true,
    needId,
    dryRun: body.confirm !== PLAYER_ALERT_RETRO_CONFIRM,
    sinceDays: sinceDays ?? PLAYER_ALERT_RETRO_DEFAULT_DAYS,
    ...(playerNumber !== undefined ? { playerNumber } : {}),
  };
}

/**
 * Dry-run counts a Need's matches and sends nothing. A confirmed call sends the standard parent
 * Need alert for matching players not yet notified, and the standard new-player coach alert to
 * this Need's coach for recent matches. The returned object has no emails, names, or player ids.
 */
export async function runPlayerAlertRetro(input: RetroRunInput): Promise<RetroRunResult> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured." };
  if (!isPlayerId(input.needId)) return { ok: false, error: "Name the Need id." };
  try {
    const [post] = await db
      .select({
        id: boardPosts.id,
        coachId: boardPosts.coachId,
        ageGroup: boardPosts.ageGroup,
        positions: boardPosts.positions,
        skillLevels: boardPosts.skillLevels,
        state: boardPosts.state,
        county: boardPosts.county,
        startsOn: boardPosts.startsOn,
        endsOn: boardPosts.endsOn,
        closesOn: boardPosts.closesOn,
        closedAt: boardPosts.closedAt,
        hiddenAt: boardPosts.hiddenAt,
        removedAt: boardPosts.removedAt,
        coachStatus: coaches.status,
        coachState: coaches.state,
        coachCounty: coaches.county,
        coachEmail: users.email,
        coachAlerts: coaches.newPlayerAlerts,
        coachToken: coaches.alertToken,
      })
      .from(boardPosts)
      .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
      .innerJoin(users, eq(users.id, coaches.userId))
      .where(eq(boardPosts.id, input.needId))
      .limit(1);
    if (!post) return { ok: false, error: "That Need is not on the board." };
    const now = new Date();
    const playerWhere = [
      eq(players.ageGroup, post.ageGroup),
      isNull(players.deletedAt),
      eq(players.paused, false),
      eq(players.adminTest, false),
      ne(players.parentId, post.coachId),
    ];
    const [playerRows, sentRows, blockedRows] = await Promise.all([
      db
        .select({
          id: players.id,
          publicNumber: players.publicNumber,
          parentId: players.parentId,
          ageGroup: players.ageGroup,
          positions: players.positions,
          skillLevels: players.skillLevels,
          state: players.state,
          county: players.county,
          status: players.status,
          adminTest: players.adminTest,
          paused: players.paused,
          deletedAt: players.deletedAt,
          createdAt: players.createdAt,
          email: users.email,
          needAlerts: parents.needAlerts,
        })
        .from(players)
        .innerJoin(parents, eq(parents.userId, players.parentId))
        .innerJoin(users, eq(users.id, players.parentId))
        .where(and(...playerWhere)),
      db.select({ parentId: needAlerts.parentId }).from(needAlerts).where(eq(needAlerts.postId, post.id)),
      db.select({ parentId: blocks.parentId }).from(blocks).where(eq(blocks.coachId, post.coachId)),
    ]);
    const openIds = await paidOpenIds(
      playerRows.map((row) => row.id),
      now,
    );
    const sent = new Set(sentRows.map((row) => row.parentId));
    const blockedParents = new Set(blockedRows.map((row) => row.parentId));
    const plan = planPlayerAlertRetro({
      need: post,
      players: playerRows.map((row) => ({
        ...row,
        listingOpen: openIds === null || openIds.has(row.id),
        blocked: blockedParents.has(row.parentId),
        alreadySent: sent.has(row.parentId),
      })),
      now,
      sinceDays: input.sinceDays,
      ...(input.playerNumber !== undefined ? { playerNumber: input.playerNumber } : {}),
    });
    if (input.dryRun) {
      return toRetroHttpBody({
        ok: true,
        dryRun: true,
        needId: post.id,
        matchedPlayersCount: plan.matchedPlayersCount,
        coachWouldReceive: plan.coachWouldReceive,
        parentWouldReceive: plan.parentWouldReceive,
      });
    }
    const parentResult = await notifyParentsOfOpenNeed(post.id);
    const byId = new Map(playerRows.map((row) => [row.id, row]));
    let coachSent = 0;
    for (const playerId of plan.coachPlayerIds) {
      const player = byId.get(playerId);
      if (!player || !post.coachEmail) continue;
      const center = findCounty(player.state, player.county);
      if (!center) continue;
      const playerLink = absoluteUrl(`/players/${player.id}`, siteOrigin());
      const unsubscribeUrl = absoluteUrl(unsubscribePath(post.coachToken), siteOrigin());
      if (!playerLink || !unsubscribeUrl) continue;
      const allowed = await consumeRateLimits([
        {
          key: `playeralert:parent:${player.parentId}`,
          limit: PLAYER_ALERT_PER_PARENT_DAILY,
          windowMs: DAY_MS,
        },
        {
          key: `playeralert:coach:${post.coachId}`,
          limit: PLAYER_ALERT_PER_COACH_DAILY,
          windowMs: DAY_MS,
        },
      ]);
      if (!allowed) continue;
      const copy = newPlayerAlertCopy({
        player: {
          id: player.id,
          ageGroup: player.ageGroup,
          positions: player.positions,
          skillLevels: player.skillLevels,
        },
        county: center,
        playerLink,
        unsubscribeUrl,
      });
      if (await sendCoachEmail(post.coachEmail, copy, unsubscribeUrl)) coachSent += 1;
    }
    return toRetroHttpBody({
      ok: true,
      dryRun: false,
      needId: post.id,
      parentSent: parentResult.sent,
      coachSent,
    });
  } catch (error) {
    console.error("Player alert retro failed", error instanceof Error ? error.name : "");
    return { ok: false, error: "Could not match this Need." };
  }
}

/** Null when paid listings are not required. Otherwise the player ids coaches can currently see. */
async function paidOpenIds(ids: string[], now: Date): Promise<Set<string> | null> {
  if (!paidListingEnforced() || ids.length === 0) return null;
  const db = getDb();
  if (!db) return new Set();
  const rows = await db
    .select({ playerId: subscriptions.playerId })
    .from(subscriptions)
    .where(
      and(inArray(subscriptions.playerId, ids), isNotNull(subscriptions.paidAt), gt(subscriptions.expiresAt, now)),
    );
  return new Set(rows.map((row) => row.playerId));
}
