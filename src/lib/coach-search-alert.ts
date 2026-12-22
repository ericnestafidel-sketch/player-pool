import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  availabilityWeekends,
  blocks,
  boardPosts,
  coachEmptySearches,
  coaches,
  coachSearchAlertSends,
  coachSearchAlerts,
  players,
  users,
} from "@/db/schema";
import { getDb } from "@/db";
import { actionExpiry, signActionToken, verifyActionToken } from "@/lib/action-token";
import { needStillOpen } from "@/lib/board-rules";
import { BASEBALL_POSITIONS, PLAYER_AGE_GROUPS } from "@/lib/coach-options";
import {
  countiesAreNearby,
  countiesWithinMiles,
  findCounty,
  type CountyCenter,
} from "@/lib/county-distance";
import { emailIsSuppressed } from "@/lib/email-suppression";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { sendNotificationsEmail } from "@/lib/marketplace-mail";
import { listingOpenForCoaches } from "@/lib/player-access";
import type { SearchFilters } from "@/lib/player-rules";

export const SEARCH_ALERT_MAX = 20;
export const SEARCH_ALERT_RADII = [25, 45, 75] as const;
export const SEARCH_ALERT_TOKEN_DAYS = 400;
export const SEARCH_ALERT_UNSUBSCRIBE_SUBJECT = "00000000-0000-4000-8000-000000000008";
export const SEARCH_ALERT_COOKIE = "pp_search_alert";
export const SEARCH_ALERT_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
export const SEARCH_ALERT_SUBJECT = "A player matching your saved search just listed";

const AGE_RE = /^\d{1,2}U\+?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SearchAlertRadius = (typeof SEARCH_ALERT_RADII)[number];

export type SearchAlertInput = {
  ageGroup: string;
  position: string;
  skillLevel: string;
  state: string;
  county: string;
  radiusMiles: number;
  weekend: string;
  status: string;
};

export type SearchAlertRow = SearchAlertInput & {
  id: string;
  coachId: string;
  paused: boolean;
  lastNotifiedAt: Date | null;
  notifyCount: number;
  createdAt: Date;
};

export type SearchAlertPlayer = {
  id: string;
  parentId: string;
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  state: string;
  county: string;
  status: string;
  lookingFor: string | null;
  paused: boolean;
  adminTest: boolean;
  deletedAt: Date | null;
  availableWeekends?: readonly string[];
};

export function isSearchAlertRadius(value: number): value is SearchAlertRadius {
  return (SEARCH_ALERT_RADII as readonly number[]).includes(value);
}

export function normalizeSearchAlertRadius(value: unknown): SearchAlertRadius {
  const n = typeof value === "number" ? value : Number(value);
  return isSearchAlertRadius(n) ? n : 45;
}

export function neighboringAges(ageGroup: string): string[] {
  const ages = [...PLAYER_AGE_GROUPS];
  const index = ages.indexOf(ageGroup);
  if (index < 0) return ageGroup ? [ageGroup] : [];
  return ages.filter((_, i) => Math.abs(i - index) <= 1);
}

export function searchAlertFromFilters(
  filters: SearchFilters,
  radiusMiles: unknown = 45,
): SearchAlertInput {
  return {
    ageGroup: filters.ageGroup.trim(),
    position: filters.position.trim(),
    skillLevel: filters.skillLevel.trim(),
    state: filters.state.trim().toUpperCase(),
    county: filters.county.trim(),
    radiusMiles: normalizeSearchAlertRadius(radiusMiles),
    weekend: filters.weekend.trim(),
    status: filters.status.trim(),
  };
}

export function searchAlertLabel(alert: SearchAlertInput): string {
  const parts = [
    alert.ageGroup || "Any age",
    alert.position || "any position",
    alert.county ? `${alert.county} Co.` : alert.state || "any area",
    `${alert.radiusMiles} mi`,
  ];
  if (alert.weekend) parts.push("weekend");
  return parts.join(" · ");
}

export function emptySearchHeadline(filters: SearchFilters): string {
  const age = filters.ageGroup || "matching";
  const where = filters.county
    ? `${filters.county} County`
    : filters.state
      ? filters.state
      : "your search";
  if (filters.ageGroup && filters.county) {
    return `No ${age} players near ${where} yet — want us to watch for you?`;
  }
  if (filters.ageGroup) return `No ${age} players yet — want us to watch for you?`;
  return "No players match yet — want us to watch for you?";
}

function isUtilityPosition(value: string): boolean {
  return value.trim().toLowerCase() === "utility";
}

/** Same Utility wildcard as Need-match alerts. Kept local to avoid a cycle with new-player-alert. */
function positionsOverlap(left: readonly string[], right: readonly string[]): boolean {
  if (left.length === 0 || right.length === 0) return false;
  if (left.some(isUtilityPosition) || right.some(isUtilityPosition)) return true;
  const set = new Set(right);
  return left.some((value) => set.has(value));
}

function statusMatches(player: SearchAlertPlayer, status: string): boolean {
  if (!status) return true;
  if (status === "pickup") return player.status === "pickup" || player.lookingFor === "both";
  if (status === "full") return player.status === "full" || player.lookingFor === "both";
  return player.status === status;
}

function locationMatches(player: SearchAlertPlayer, alert: SearchAlertInput): boolean {
  if (alert.county && alert.state) {
    const playerCenter = findCounty(player.state, player.county);
    const alertCenter = findCounty(alert.state, alert.county);
    if (!playerCenter || !alertCenter) return false;
    return countiesAreNearby(playerCenter, alertCenter, alert.radiusMiles);
  }
  if (alert.state) return player.state === alert.state;
  return true;
}

/**
 * Saved-search match: age if set, position if set ("Utility" matches any position
 * both ways), 45-mile (or chosen) radius when county is set, availability when set.
 * Skill level never gates.
 */
export function searchAlertMatchesPlayer(alert: SearchAlertInput, player: SearchAlertPlayer): boolean {
  if (player.adminTest || player.paused || player.deletedAt || player.status === "not") return false;
  if (alert.ageGroup && player.ageGroup !== alert.ageGroup) return false;
  if (alert.position && !positionsOverlap([alert.position], player.positions)) return false;
  if (!locationMatches(player, alert)) return false;
  if (!statusMatches(player, alert.status)) return false;
  if (alert.weekend) {
    const weekends = player.availableWeekends ?? [];
    if (!weekends.includes(alert.weekend)) return false;
  }
  return true;
}

export function coachesForSearchAlert(input: {
  player: SearchAlertPlayer;
  alerts: readonly SearchAlertRow[];
  alreadyEmailedCoachIds: ReadonlySet<string>;
}): { coachId: string; alertIds: string[] }[] {
  const byCoach = new Map<string, string[]>();
  for (const alert of input.alerts) {
    if (alert.paused) continue;
    if (input.alreadyEmailedCoachIds.has(alert.coachId)) continue;
    if (!searchAlertMatchesPlayer(alert, input.player)) continue;
    const list = byCoach.get(alert.coachId);
    if (list) list.push(alert.id);
    else byCoach.set(alert.coachId, [alert.id]);
  }
  return [...byCoach.entries()].map(([coachId, alertIds]) => ({ coachId, alertIds }));
}

function allowedPositions(values: readonly string[]): string[] {
  return values.filter((value) => (BASEBALL_POSITIONS as readonly string[]).includes(value));
}

export function searchAlertEmailCopy(input: {
  player: Pick<SearchAlertPlayer, "ageGroup" | "positions">;
  county: CountyCenter;
  poolLink: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const lines = ["A new player just listed on Player Pool that matches a search alert you saved.", ""];
  if (AGE_RE.test(input.player.ageGroup)) lines.push(`Age group: ${input.player.ageGroup}`);
  const positions = allowedPositions(input.player.positions);
  if (positions.length > 0) lines.push(`Position(s): ${positions.join(", ")}`);
  lines.push(`Area: ${input.county.name} Co., ${input.county.state}`);
  lines.push(
    "",
    "Log in to view the pool:",
    input.poolLink,
    "",
    "You get this because you asked us to watch for a matching player. To stop these emails, use this link:",
    input.unsubscribeUrl,
    "",
    "The Player Pool team",
  );
  return { subject: SEARCH_ALERT_SUBJECT, text: lines.join("\n") };
}

export function searchAlertCopyIsPrivate(text: string): boolean {
  return !/player\s*#|@[a-z0-9.-]+\.[a-z]{2,}|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\btown\b|\bphone\b|home address/i.test(
    text,
  );
}

export function searchAlertUnsubscribePath(token: string): string {
  return `/search-alert-unsubscribe/${token}`;
}

export function signSearchAlertUnsubscribe(coachId: string, now = new Date()): string | null {
  return signActionToken({
    purpose: "search-alert-unsubscribe",
    subjectId: SEARCH_ALERT_UNSUBSCRIBE_SUBJECT,
    actorId: coachId,
    recordId: SEARCH_ALERT_UNSUBSCRIBE_SUBJECT,
    exp: actionExpiry(now, SEARCH_ALERT_TOKEN_DAYS),
  });
}

export function verifySearchAlertUnsubscribe(
  token: string,
  now = new Date(),
): { ok: true; coachId: string } | { ok: false } {
  const verified = verifyActionToken(token, { purpose: "search-alert-unsubscribe", now });
  if (!verified.ok) return { ok: false };
  if (verified.payload.subjectId !== SEARCH_ALERT_UNSUBSCRIBE_SUBJECT) return { ok: false };
  return { ok: true, coachId: verified.payload.actorId };
}

export type SearchAlertRepo = {
  count(coachId: string): Promise<number>;
  insert(coachId: string, input: SearchAlertInput): Promise<SearchAlertRow>;
  list(coachId: string): Promise<SearchAlertRow[]>;
  setPaused(coachId: string, alertId: string, paused: boolean): Promise<boolean>;
  remove(coachId: string, alertId: string): Promise<boolean>;
  pauseAll(coachId: string): Promise<number>;
};

export function memorySearchAlertRepo(): SearchAlertRepo & { rows: SearchAlertRow[] } {
  const rows: SearchAlertRow[] = [];
  return {
    rows,
    async count(coachId) {
      return rows.filter((row) => row.coachId === coachId).length;
    },
    async insert(coachId, input) {
      const row: SearchAlertRow = {
        ...input,
        id: crypto.randomUUID(),
        coachId,
        paused: false,
        lastNotifiedAt: null,
        notifyCount: 0,
        createdAt: new Date(),
      };
      rows.push(row);
      return row;
    },
    async list(coachId) {
      return rows.filter((row) => row.coachId === coachId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
    async setPaused(coachId, alertId, paused) {
      const row = rows.find((item) => item.coachId === coachId && item.id === alertId);
      if (!row) return false;
      row.paused = paused;
      return true;
    },
    async remove(coachId, alertId) {
      const index = rows.findIndex((item) => item.coachId === coachId && item.id === alertId);
      if (index < 0) return false;
      rows.splice(index, 1);
      return true;
    },
    async pauseAll(coachId) {
      let n = 0;
      for (const row of rows) {
        if (row.coachId === coachId && !row.paused) {
          row.paused = true;
          n += 1;
        }
      }
      return n;
    },
  };
}

function rowFromDb(row: typeof coachSearchAlerts.$inferSelect): SearchAlertRow {
  return {
    id: row.id,
    coachId: row.coachId,
    ageGroup: row.ageGroup,
    position: row.position,
    skillLevel: row.skillLevel,
    state: row.state,
    county: row.county,
    radiusMiles: row.radiusMiles,
    weekend: row.weekend,
    status: row.status,
    paused: row.paused,
    lastNotifiedAt: row.lastNotifiedAt,
    notifyCount: row.notifyCount,
    createdAt: row.createdAt,
  };
}

export const dbSearchAlertRepo: SearchAlertRepo = {
  async count(coachId) {
    const db = getDb();
    if (!db) return 0;
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(coachSearchAlerts)
      .where(eq(coachSearchAlerts.coachId, coachId));
    return row?.count ?? 0;
  },
  async insert(coachId, input) {
    const db = getDb();
    if (!db) throw new Error("no-db");
    const [row] = await db
      .insert(coachSearchAlerts)
      .values({ coachId, ...input })
      .returning();
    if (!row) throw new Error("insert-failed");
    return rowFromDb(row);
  },
  async list(coachId) {
    const db = getDb();
    if (!db) return [];
    const rows = await db
      .select()
      .from(coachSearchAlerts)
      .where(eq(coachSearchAlerts.coachId, coachId))
      .orderBy(desc(coachSearchAlerts.createdAt));
    return rows.map(rowFromDb);
  },
  async setPaused(coachId, alertId, paused) {
    const db = getDb();
    if (!db || !UUID_RE.test(alertId)) return false;
    const [row] = await db
      .update(coachSearchAlerts)
      .set({ paused, updatedAt: new Date() })
      .where(and(eq(coachSearchAlerts.id, alertId), eq(coachSearchAlerts.coachId, coachId)))
      .returning({ id: coachSearchAlerts.id });
    return Boolean(row);
  },
  async remove(coachId, alertId) {
    const db = getDb();
    if (!db || !UUID_RE.test(alertId)) return false;
    const [row] = await db
      .delete(coachSearchAlerts)
      .where(and(eq(coachSearchAlerts.id, alertId), eq(coachSearchAlerts.coachId, coachId)))
      .returning({ id: coachSearchAlerts.id });
    return Boolean(row);
  },
  async pauseAll(coachId) {
    const db = getDb();
    if (!db) return 0;
    const rows = await db
      .update(coachSearchAlerts)
      .set({ paused: true, updatedAt: new Date() })
      .where(and(eq(coachSearchAlerts.coachId, coachId), eq(coachSearchAlerts.paused, false)))
      .returning({ id: coachSearchAlerts.id });
    return rows.length;
  },
};

export async function createCoachSearchAlert(
  coachId: string,
  input: SearchAlertInput,
  repo: SearchAlertRepo = dbSearchAlertRepo,
): Promise<{ ok: true; alert: SearchAlertRow } | { ok: false; error: string }> {
  const existing = await repo.list(coachId);
  const normalized = {
    ...input,
    radiusMiles: normalizeSearchAlertRadius(input.radiusMiles),
  };
  const duplicate = existing.find(
    (row) =>
      row.ageGroup === normalized.ageGroup &&
      row.position === normalized.position &&
      row.state === normalized.state &&
      row.county === normalized.county &&
      row.radiusMiles === normalized.radiusMiles &&
      row.weekend === normalized.weekend &&
      row.status === normalized.status,
  );
  if (duplicate) return { ok: true, alert: duplicate };
  if (existing.length >= SEARCH_ALERT_MAX) {
    return { ok: false, error: "You can save up to 20 search alerts. Delete one first." };
  }
  const alert = await repo.insert(coachId, normalized);
  return { ok: true, alert };
}

export async function listCoachSearchAlerts(
  coachId: string,
  repo: SearchAlertRepo = dbSearchAlertRepo,
): Promise<SearchAlertRow[]> {
  return repo.list(coachId);
}

export async function setCoachSearchAlertPaused(
  coachId: string,
  alertId: string,
  paused: boolean,
  repo: SearchAlertRepo = dbSearchAlertRepo,
): Promise<boolean> {
  return repo.setPaused(coachId, alertId, paused);
}

export async function deleteCoachSearchAlert(
  coachId: string,
  alertId: string,
  repo: SearchAlertRepo = dbSearchAlertRepo,
): Promise<boolean> {
  return repo.remove(coachId, alertId);
}

export async function pauseCoachSearchAlertsByToken(token: string, now = new Date()): Promise<boolean> {
  const verified = verifySearchAlertUnsubscribe(token, now);
  if (!verified.ok) return false;
  await dbSearchAlertRepo.pauseAll(verified.coachId);
  return true;
}

export async function logEmptyCoachSearch(coachId: string, filters: SearchFilters): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db.insert(coachEmptySearches).values({
      coachId,
      ageGroup: filters.ageGroup,
      position: filters.position,
      state: filters.state,
      county: filters.county,
    });
  } catch (error) {
    console.error("Could not log an empty coach search", error instanceof Error ? error.name : "");
  }
}

export function serializePendingSearchAlert(input: SearchAlertInput): string {
  return JSON.stringify(input);
}

export function parsePendingSearchAlert(raw: string | undefined): SearchAlertInput | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const text = (key: string) => (typeof parsed[key] === "string" ? parsed[key].trim() : "");
    return {
      ageGroup: text("ageGroup"),
      position: text("position"),
      skillLevel: text("skillLevel"),
      state: text("state").toUpperCase(),
      county: text("county"),
      radiusMiles: normalizeSearchAlertRadius(parsed["radiusMiles"]),
      weekend: text("weekend"),
      status: text("status"),
    };
  } catch {
    return null;
  }
}

export async function matchingOpenNeedForSearch(
  coachId: string,
  filters: SearchFilters,
  now = new Date(),
): Promise<{ ageGroup: string; county: string } | null> {
  const db = getDb();
  if (!db) return null;
  const rows = await db
    .select({
      ageGroup: boardPosts.ageGroup,
      county: boardPosts.county,
      state: boardPosts.state,
      closesOn: boardPosts.closesOn,
      endsOn: boardPosts.endsOn,
      closedAt: boardPosts.closedAt,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
    })
    .from(boardPosts)
    .where(eq(boardPosts.coachId, coachId));
  for (const row of rows) {
    if (row.closedAt || row.hiddenAt || row.removedAt) continue;
    if (!needStillOpen(row.closesOn, row.endsOn, now)) continue;
    if (filters.ageGroup && row.ageGroup !== filters.ageGroup) continue;
    if (filters.county && row.county.toLowerCase() !== filters.county.toLowerCase()) continue;
    if (filters.state && row.state !== filters.state) continue;
    return { ageGroup: row.ageGroup, county: row.county };
  }
  return null;
}

export function nearbyCountiesForSearch(state: string, county: string, miles: number): CountyCenter[] {
  const center = findCounty(state, county);
  if (!center) return [];
  return countiesWithinMiles(center, miles);
}

/**
 * Email approved coaches whose saved search matches this newly published player.
 * Skip a coach who already received the standard new-player Need alert for this player.
 * One email per coach even if several alerts match. Never throws.
 */
export async function notifyCoachesOfSearchAlerts(
  playerId: string,
  alreadyEmailedCoachIds: readonly string[] = [],
): Promise<{ sent: number }> {
  try {
    return await notifySearchAlerts(playerId, alreadyEmailedCoachIds);
  } catch (error) {
    console.error("Could not send saved-search alerts", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

async function notifySearchAlerts(
  playerId: string,
  alreadyEmailedCoachIds: readonly string[],
): Promise<{ sent: number }> {
  const db = getDb();
  if (!db || !UUID_RE.test(playerId)) return { sent: 0 };
  const [player] = await db
    .select({
      id: players.id,
      parentId: players.parentId,
      ageGroup: players.ageGroup,
      positions: players.positions,
      skillLevels: players.skillLevels,
      state: players.state,
      county: players.county,
      status: players.status,
      lookingFor: players.lookingFor,
      paused: players.paused,
      adminTest: players.adminTest,
      deletedAt: players.deletedAt,
    })
    .from(players)
    .where(eq(players.id, playerId))
    .limit(1);
  if (!player || player.adminTest || player.paused || player.deletedAt || player.status === "not") {
    return { sent: 0 };
  }
  if (!(await listingOpenForCoaches(player))) return { sent: 0 };
  const center = findCounty(player.state, player.county);
  if (!center) return { sent: 0 };
  const weekendRows = await db
    .select({ weekendStart: availabilityWeekends.weekendStart })
    .from(availabilityWeekends)
    .where(and(eq(availabilityWeekends.playerId, player.id), eq(availabilityWeekends.state, "avail")));
  const alertPlayer: SearchAlertPlayer = {
    ...player,
    availableWeekends: weekendRows.map((row) => row.weekendStart),
  };
  const alertRows = await db.select().from(coachSearchAlerts).where(eq(coachSearchAlerts.paused, false));
  const already = new Set(alreadyEmailedCoachIds);
  const priorSends = await db
    .select({ coachId: coachSearchAlertSends.coachId })
    .from(coachSearchAlertSends)
    .where(eq(coachSearchAlertSends.playerId, player.id));
  for (const row of priorSends) already.add(row.coachId);
  const matches = coachesForSearchAlert({
    player: alertPlayer,
    alerts: alertRows.map(rowFromDb),
    alreadyEmailedCoachIds: already,
  });
  if (matches.length === 0) return { sent: 0 };
  const coachIds = matches.map((match) => match.coachId);
  const coachRows = await db
    .select({
      coachId: coaches.userId,
      email: users.email,
      status: coaches.status,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(and(inArray(coaches.userId, coachIds), eq(coaches.status, "approved")));
  const blocked = await db
    .select({ coachId: blocks.coachId })
    .from(blocks)
    .where(and(eq(blocks.parentId, player.parentId), inArray(blocks.coachId, coachIds)));
  const blockedIds = new Set(blocked.map((row) => row.coachId));
  const poolLink = absoluteUrl("/coach/search", siteOrigin());
  if (!poolLink) return { sent: 0 };
  let sent = 0;
  for (const match of matches) {
    const coach = coachRows.find((row) => row.coachId === match.coachId);
    if (!coach?.email) continue;
    if (coach.coachId === player.parentId) continue;
    if (blockedIds.has(coach.coachId)) continue;
    if (await emailIsSuppressed(coach.email)) continue;
    const token = signSearchAlertUnsubscribe(coach.coachId);
    if (!token) continue;
    const unsubscribeUrl = absoluteUrl(searchAlertUnsubscribePath(token), siteOrigin());
    if (!unsubscribeUrl) continue;
    const inserted = await db
      .insert(coachSearchAlertSends)
      .values({ coachId: coach.coachId, playerId: player.id })
      .onConflictDoNothing({
        target: [coachSearchAlertSends.coachId, coachSearchAlertSends.playerId],
      })
      .returning({ id: coachSearchAlertSends.id });
    if (inserted.length === 0) continue;
    const copy = searchAlertEmailCopy({
      player: alertPlayer,
      county: center,
      poolLink,
      unsubscribeUrl,
    });
    const outcome = await sendNotificationsEmail(coach.email, copy, unsubscribeUrl);
    if (outcome !== "sent") {
      await db
        .delete(coachSearchAlertSends)
        .where(eq(coachSearchAlertSends.id, inserted[0]!.id));
      continue;
    }
    sent += 1;
    const now = new Date();
    await db
      .update(coachSearchAlerts)
      .set({
        lastNotifiedAt: now,
        notifyCount: sql`${coachSearchAlerts.notifyCount} + 1`,
        updatedAt: now,
      })
      .where(inArray(coachSearchAlerts.id, match.alertIds));
  }
  return { sent };
}
