import { and, eq, gte, inArray, isNull, ne, notExists } from "drizzle-orm";
import { blocks, boardPosts, coaches, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { indianaToday, needStillOpen } from "@/lib/board-rules";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS } from "@/lib/coach-options";
import { countiesAreNearby, findCounty, NEARBY_MILES, type CountyCenter } from "@/lib/county-distance";
import { resendEmailBody } from "@/lib/email-layout";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { notifyCoachesOfSearchAlerts } from "@/lib/coach-search-alert";
import { emailIsSuppressed } from "@/lib/email-suppression";
import { listingOpenForCoaches } from "@/lib/player-access";
import { consumeRateLimits } from "@/lib/rate-limit";

/** At most this many alert emails per coach per day. Extra ones are dropped, not queued. */
export const PLAYER_ALERT_PER_COACH_DAILY = 10;
/** A parent adding many profiles cannot fan out unlimited email. */
export const PLAYER_ALERT_PER_PARENT_DAILY = 3;
/** Safety cap on recipients for one new player. */
export const PLAYER_ALERT_MAX_RECIPIENTS = 200;

const DAY_MS = 24 * 60 * 60 * 1000;
const AGE_RE = /^\d{1,2}U\+?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const NEW_PLAYER_ALERT_SUBJECT = "A new player matches an open Need you posted";

export type AlertPlayer = {
  id: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
};

function allowed(values: readonly string[], list: readonly string[]): string[] {
  return values.filter((value) => list.includes(value));
}

/**
 * The email says only the age group, positions, skill level, and county/state, plus two links.
 * Position and level text must match the site's fixed lists, the age must look like "12U", and the
 * county name comes from the Census table, so no name, town, email, or phone can get in.
 */
export function newPlayerAlertCopy(input: {
  player: AlertPlayer;
  county: CountyCenter;
  playerLink: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const { player, county } = input;
  const lines = [
    "A new player just joined Player Pool within about " +
      NEARBY_MILES +
      " miles of an open Need you posted, and they match that Need.",
    "",
  ];
  if (AGE_RE.test(player.ageGroup)) lines.push(`Age group: ${player.ageGroup}`);
  const positions = allowed(player.positions, BASEBALL_POSITIONS);
  if (positions.length > 0) lines.push(`Position(s): ${positions.join(", ")}`);
  const levels = allowed(player.skillLevels, BASEBALL_LEVELS);
  if (levels.length > 0) lines.push(`Skill level: ${levels.join(", ")}`);
  lines.push(`Area: ${county.name} Co., ${county.state}`);
  lines.push(
    "",
    "Log in to see the profile and message the family through Player Pool:",
    input.playerLink,
    "",
    "You get this because you are an approved coach on Player Pool with an open Need this player matches. To stop these emails, use this link:",
    input.unsubscribeUrl,
    "",
    "The Player Pool team",
  );
  return { subject: NEW_PLAYER_ALERT_SUBJECT, text: lines.join("\n") };
}

export function unsubscribePath(token: string): string {
  return `/unsubscribe/${token}`;
}

export function isAlertToken(value: string): boolean {
  return UUID_RE.test(value);
}

/** True when both Resend settings are present. Booleans only, never the values. */
export function coachEmailConfigured(): boolean {
  return Boolean(process.env["RESEND_API_KEY"]?.trim() && process.env["NOTIFY_FROM_EMAIL"]?.trim());
}

export type CoachEmailOutcome = "sent" | "not_configured" | "failed" | "suppressed";

/** Like sendCoachEmail, but says why it did not send. */
export async function sendCoachEmailOutcome(
  to: string,
  copy: { subject: string; text: string },
  unsubscribeUrl?: string,
): Promise<CoachEmailOutcome> {
  const key = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["NOTIFY_FROM_EMAIL"]?.trim();
  if (!key || !from) {
    console.info("Player Pool coach email skipped (RESEND_API_KEY or NOTIFY_FROM_EMAIL is not set).");
    return "not_configured";
  }
  if (await emailIsSuppressed(to)) {
    console.info("Player Pool coach email skipped (address is suppressed).");
    return "suppressed";
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        resendEmailBody({
          from,
          to,
          subject: copy.subject,
          text: copy.text,
          headers: unsubscribeUrl
            ? {
                "List-Unsubscribe": `<${unsubscribeUrl}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              }
            : undefined,
        }),
      ),
    });
    if (!response.ok) {
      console.error("Player Pool coach email failed", response.status);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Player Pool coach email failed", error instanceof Error ? error.name : "");
    return "failed";
  }
}

export async function sendCoachEmail(to: string, copy: { subject: string; text: string }, unsubscribeUrl: string): Promise<boolean> {
  return (await sendCoachEmailOutcome(to, copy, unsubscribeUrl)) === "sent";
}

export type NewPlayerAlertCoach = {
  coachId: string;
  state: string;
  county: string;
  email: string | null;
  status: "pending" | "approved" | "denied" | "suspended";
  newPlayerAlerts: boolean;
  /** True when the player's parent has blocked this coach. */
  blocked: boolean;
};

export type NewPlayerAlertNeed = {
  coachId: string;
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  state: string;
  county: string;
  closedAt: Date | null;
  hiddenAt: Date | null;
  removedAt: Date | null;
  closesOn: string;
  endsOn: string;
};

/**
 * A profile coaches can be told about: not an admin test, the family is looking for a team
 * (status is not "not"), and the listing is not paused or deleted. Paid-listing enforcement
 * stays in listingOpenForCoaches.
 */
export function playerCanTriggerNewPlayerAlert(player: {
  adminTest: boolean;
  status: string;
  paused: boolean;
  deletedAt: Date | null;
}): boolean {
  return !player.adminTest && player.status !== "not" && !player.paused && player.deletedAt === null;
}

/** Approved, opted in, not the parent who added the player, not blocked, and reachable by email. */
export function coachEligibleForNewPlayerAlert(coach: NewPlayerAlertCoach, parentId: string): boolean {
  return (
    coach.status === "approved" &&
    coach.newPlayerAlerts &&
    coach.coachId !== parentId &&
    !coach.blocked &&
    Boolean(coach.email)
  );
}

/**
 * Same open-Need rule as the board: not closed, hidden, or removed, and both the close date and
 * the end date are still today or later in Indiana. Past either date, the Need is expired.
 */
export function needOpenForNewPlayerAlert(
  need: Pick<NewPlayerAlertNeed, "closedAt" | "hiddenAt" | "removedAt" | "closesOn" | "endsOn">,
  now: Date,
): boolean {
  if (need.closedAt || need.hiddenAt || need.removedAt) return false;
  return needStillOpen(need.closesOn, need.endsOn, now);
}

function isUtilityPosition(value: string): boolean {
  return value.trim().toLowerCase() === "utility";
}

function listsShareValue(left: readonly string[], right: readonly string[]): boolean {
  if (left.length === 0 || right.length === 0) return false;
  const set = new Set(right);
  return left.some((value) => set.has(value));
}

/**
 * Shared position labels for coach new-player alerts, parent Need alerts, and the retro alert.
 * "Utility" on either side (any capitalization of that word) matches any non-empty position
 * list on the other. Search "Any" is still not a saved value. An empty list on either side
 * does not match.
 */
export function positionsOverlap(left: readonly string[], right: readonly string[]): boolean {
  if (left.length === 0 || right.length === 0) return false;
  if (left.some(isUtilityPosition) || right.some(isUtilityPosition)) return true;
  return listsShareValue(left, right);
}

/**
 * Shared skill levels when the Need lists any. An open Need with no skill level does not filter
 * on skill. A Need that lists levels matches only a player who lists at least one of them.
 * "Utility" is a position wildcard only. It does not widen skill matching.
 */
export function skillLevelsMatch(playerLevels: readonly string[], needLevels: readonly string[]): boolean {
  const levels = needLevels.map((level) => level.trim()).filter(Boolean);
  if (levels.length === 0) return true;
  return listsShareValue(playerLevels, levels);
}

/**
 * True when this open Need matches the player: same age label, a shared position ("Utility" on
 * either side matches any non-empty position list), skill level when the Need lists one, and
 * county centers within about 45 miles. The Need's county is used when it resolves. When it
 * does not, the coach's home county is used.
 */
export function openNeedMatchesPlayer(
  player: {
    ageGroup: string;
    positions: readonly string[];
    skillLevels: readonly string[];
    state: string;
    county: string;
  },
  need: NewPlayerAlertNeed,
  coach: { state: string; county: string },
  now: Date,
): boolean {
  if (!needOpenForNewPlayerAlert(need, now)) return false;
  if (player.ageGroup !== need.ageGroup) return false;
  if (!positionsOverlap(player.positions, need.positions)) return false;
  if (!skillLevelsMatch(player.skillLevels, need.skillLevels)) return false;
  const playerCenter = findCounty(player.state, player.county);
  if (!playerCenter) return false;
  const needCenter = findCounty(need.state, need.county) ?? findCounty(coach.state, coach.county);
  if (!needCenter) return false;
  return countiesAreNearby(playerCenter, needCenter);
}

/**
 * Approved, opted-in coaches with at least one matching open Need. Several matching Needs for
 * the same coach still return that coach once.
 */
export function selectCoachesForNewPlayerAlert<T extends NewPlayerAlertCoach>(input: {
  player: {
    parentId: string;
    ageGroup: string;
    positions: readonly string[];
    skillLevels: readonly string[];
    state: string;
    county: string;
  };
  coaches: readonly T[];
  needs: readonly NewPlayerAlertNeed[];
  now?: Date;
}): T[] {
  const now = input.now ?? new Date();
  const needsByCoach = new Map<string, NewPlayerAlertNeed[]>();
  for (const need of input.needs) {
    const list = needsByCoach.get(need.coachId);
    if (list) list.push(need);
    else needsByCoach.set(need.coachId, [need]);
  }
  const seen = new Set<string>();
  const matched: T[] = [];
  for (const coach of input.coaches) {
    if (seen.has(coach.coachId)) continue;
    if (!coachEligibleForNewPlayerAlert(coach, input.player.parentId)) continue;
    const needs = needsByCoach.get(coach.coachId) ?? [];
    const hit = needs.some((need) => openNeedMatchesPlayer(input.player, need, coach, now));
    if (!hit) continue;
    seen.add(coach.coachId);
    matched.push(coach);
  }
  return matched;
}

/**
 * Email each approved, opted-in coach who has an open Need within about 45 miles that matches
 * this newly added player. Call it once, after the profile is saved and only for a new profile.
 * It never throws, so it cannot fail the save. One coach gets at most one email for this player.
 */
export async function notifyCoachesOfNewPlayer(playerId: string): Promise<{ sent: number }> {
  try {
    return await notify(playerId);
  } catch (error) {
    console.error("Could not send new-player alerts", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

async function notify(playerId: string): Promise<{ sent: number }> {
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
      paused: players.paused,
      adminTest: players.adminTest,
      deletedAt: players.deletedAt,
    })
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);
  // Only a profile that coaches can actually see, and one whose family is looking for a team.
  if (!player || !playerCanTriggerNewPlayerAlert(player)) return { sent: 0 };
  if (!(await listingOpenForCoaches(player))) return { sent: 0 };
  const center = findCounty(player.state, player.county);
  if (!center) return { sent: 0 };
  const emailedCoachIds: string[] = [];
  const parentAllowed = await consumeRateLimits([
    {
      key: `playeralert:parent:${player.parentId}`,
      limit: PLAYER_ALERT_PER_PARENT_DAILY,
      windowMs: DAY_MS,
    },
  ]);
  if (parentAllowed) {
    const now = new Date();
    const today = indianaToday(now);
    const candidates = await db
      .select({
        coachId: coaches.userId,
        state: coaches.state,
        county: coaches.county,
        token: coaches.alertToken,
        email: users.email,
        status: coaches.status,
        newPlayerAlerts: coaches.newPlayerAlerts,
      })
      .from(coaches)
      .innerJoin(users, eq(users.id, coaches.userId))
      .where(
        and(
          eq(coaches.status, "approved"),
          eq(coaches.newPlayerAlerts, true),
          // The coach is not the parent who added this player.
          ne(coaches.userId, player.parentId),
          // A parent who blocked a coach is never shown to them.
          notExists(
            db
              .select({ parentId: blocks.parentId })
              .from(blocks)
              .where(and(eq(blocks.parentId, player.parentId), eq(blocks.coachId, coaches.userId))),
          ),
        ),
      );
    if (candidates.length > 0) {
      const needs = await db
        .select({
          coachId: boardPosts.coachId,
          ageGroup: boardPosts.ageGroup,
          positions: boardPosts.positions,
          skillLevels: boardPosts.skillLevels,
          state: boardPosts.state,
          county: boardPosts.county,
          closedAt: boardPosts.closedAt,
          hiddenAt: boardPosts.hiddenAt,
          removedAt: boardPosts.removedAt,
          closesOn: boardPosts.closesOn,
          endsOn: boardPosts.endsOn,
        })
        .from(boardPosts)
        .where(
          and(
            inArray(
              boardPosts.coachId,
              candidates.map((coach) => coach.coachId),
            ),
            isNull(boardPosts.closedAt),
            isNull(boardPosts.hiddenAt),
            isNull(boardPosts.removedAt),
            gte(boardPosts.closesOn, today),
            gte(boardPosts.endsOn, today),
          ),
        );
      const recipients = selectCoachesForNewPlayerAlert({
        player,
        coaches: candidates.map((coach) => ({ ...coach, blocked: false })),
        needs,
        now,
      }).slice(0, PLAYER_ALERT_MAX_RECIPIENTS);
      for (const coach of recipients) {
        if (!coach.email) continue;
        const playerLink = absoluteUrl(`/players/${player.id}`, siteOrigin());
        const unsubscribeUrl = absoluteUrl(unsubscribePath(coach.token), siteOrigin());
        if (!playerLink || !unsubscribeUrl) continue;
        const allowedToday = await consumeRateLimits([
          {
            key: `playeralert:coach:${coach.coachId}`,
            limit: PLAYER_ALERT_PER_COACH_DAILY,
            windowMs: DAY_MS,
          },
        ]);
        if (!allowedToday) continue;
        const copy = newPlayerAlertCopy({ player, county: center, playerLink, unsubscribeUrl });
        if (await sendCoachEmail(coach.email, copy, unsubscribeUrl)) {
          emailedCoachIds.push(coach.coachId);
        }
      }
    }
  }
  await notifyCoachesOfSearchAlerts(player.id, emailedCoachIds);
  return { sent: emailedCoachIds.length };
}

/** One-click unsubscribe from the emailed link. True when a coach matched the token. */
export async function unsubscribeByToken(token: string): Promise<boolean> {
  const db = getDb();
  if (!db || !isAlertToken(token)) return false;
  const [row] = await db
    .update(coaches)
    .set({ newPlayerAlerts: false })
    .where(eq(coaches.alertToken, token))
    .returning({ id: coaches.userId });
  return Boolean(row);
}

export async function setNewPlayerAlerts(coachId: string, enabled: boolean): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db.update(coaches).set({ newPlayerAlerts: enabled }).where(eq(coaches.userId, coachId));
}
