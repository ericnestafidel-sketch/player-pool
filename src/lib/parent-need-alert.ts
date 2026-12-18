import { and, eq, gt, gte, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { boardPosts, coaches, needAlerts, parents, players, subscriptions, users } from "@/db/schema";
import { getDb } from "@/db";
import { formatLongDate, indianaToday } from "@/lib/board-rules";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS } from "@/lib/coach-options";
import { countiesAreNearby, findCounty, NEARBY_MILES, type CountyCenter } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  isAlertToken,
  needOpenForNewPlayerAlert,
  openNeedMatchesPlayer,
  sendCoachEmail,
  unsubscribePath,
  type NewPlayerAlertNeed,
} from "@/lib/new-player-alert";
import { isPlayerId, listingOpenForCoaches, paidListingEnforced } from "@/lib/player-access";

const AGE_RE = /^\d{1,2}U\+?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTY_NAME = /^[A-Za-z][A-Za-z .'-]*$/;
const BOARD_STATE = /^(IN|IL|OH)$/;

export const PARENT_NEED_ALERT_SUBJECT = "A new Need matches your player";

export type ParentNeedPlayer = {
  parentId: string;
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  state: string;
  county: string;
  adminTest: boolean;
  paused: boolean;
  deletedAt: Date | null;
  /** False when a paid listing is required and this profile does not have one. Omitted means open. */
  listingOpen?: boolean;
};

export type ParentNeedCandidate = {
  parentId: string;
  email: string | null;
  needAlerts: boolean;
  /** True when this parent was already recorded for this Need. */
  alreadySent: boolean;
};

export type ParentNeedDecision = {
  parentId: string;
  /** Send the email. False when the parent opted out or has no email address. The row is still recorded. */
  deliver: boolean;
};

/** A profile coaches can see: not a TEST profile, not paused, and not waiting to be purged. */
export function playerVisibleForNeedAlert(player: {
  adminTest: boolean;
  paused: boolean;
  deletedAt: Date | null;
  listingOpen?: boolean;
}): boolean {
  if (player.adminTest || player.paused || player.deletedAt) return false;
  return player.listingOpen !== false;
}

/**
 * The same "on the board" rule as an open Need: the coach is approved, and the Need is not closed,
 * hidden, removed, or past its close date or end date.
 */
export function needVisibleOnBoard(
  need: {
    coachStatus: string;
    closedAt: Date | null;
    hiddenAt: Date | null;
    removedAt: Date | null;
    closesOn: string;
    endsOn: string;
  },
  now: Date,
): boolean {
  if (need.coachStatus !== "approved") return false;
  return needOpenForNewPlayerAlert(need, now);
}

/** Reassigning a Need that is already on the board does not email. Email only when this move makes it live. */
export function parentNeedAlertOnTransition(wasLive: boolean, nowLive: boolean): boolean {
  return !wasLive && nowLive;
}

/**
 * One decision per parent. A parent is included when at least one visible player matches the Need
 * on the same fields as a coach new-player alert: age group, a shared position ("Utility" on
 * either side matches any non-empty position list), skill level when the Need lists one, and
 * county centers within about 45 miles. Several children still produce one
 * decision. Opted-out parents are included with deliver false so the sent-log is written once.
 * A parent already recorded for this Need is left out.
 */
export function decideParentNeedAlerts(input: {
  need: NewPlayerAlertNeed;
  coach: { userId: string; state: string; county: string; status: string };
  players: readonly ParentNeedPlayer[];
  parents: readonly ParentNeedCandidate[];
  now?: Date;
}): ParentNeedDecision[] {
  const now = input.now ?? new Date();
  if (
    !needVisibleOnBoard(
      {
        coachStatus: input.coach.status,
        closedAt: input.need.closedAt,
        hiddenAt: input.need.hiddenAt,
        removedAt: input.need.removedAt,
        closesOn: input.need.closesOn,
        endsOn: input.need.endsOn,
      },
      now,
    )
  ) {
    return [];
  }
  const byParent = new Map<string, ParentNeedPlayer[]>();
  for (const player of input.players) {
    const list = byParent.get(player.parentId);
    if (list) list.push(player);
    else byParent.set(player.parentId, [player]);
  }
  const seen = new Set<string>();
  const decisions: ParentNeedDecision[] = [];
  for (const parent of input.parents) {
    if (seen.has(parent.parentId) || parent.alreadySent || parent.parentId === input.coach.userId) continue;
    seen.add(parent.parentId);
    const matched = (byParent.get(parent.parentId) ?? []).some(
      (player) => playerVisibleForNeedAlert(player) && openNeedMatchesPlayer(player, input.need, input.coach, now),
    );
    if (!matched) continue;
    decisions.push({
      parentId: parent.parentId,
      deliver: parent.needAlerts && Boolean(parent.email?.trim()),
    });
  }
  return decisions;
}

function allowed(values: readonly string[], list: readonly string[]): string[] {
  return values.filter((value) => list.includes(value));
}

function seasonDate(iso: string): string | null {
  if (!ISO_DATE.test(iso)) return null;
  const label = formatLongDate(iso);
  if (label === iso) return null;
  return label;
}

function safeLink(url: string, prefix: "/board/" | "/unsubscribe/"): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (!parsed.pathname.startsWith(prefix)) return null;
  return parsed.toString();
}

/**
 * Only the Need fields a signed-in parent sees on the board: age group, positions, skill level,
 * season dates, and county. No child name, no player details, no team, and no coach email or phone.
 * Age, position, and level text must be from the site's lists. The county must be a Census county.
 */
export function parentNeedAlertCopy(input: {
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  startsOn: string;
  endsOn: string;
  county: CountyCenter | null;
  needLink: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const lines = [
    "A new Need on the Coach Needs Board matches your player's age group and position, and it is within about " +
      NEARBY_MILES +
      " miles.",
    "",
  ];
  if (AGE_RE.test(input.ageGroup)) lines.push(`Age group: ${input.ageGroup}`);
  const positions = allowed(input.positions, BASEBALL_POSITIONS);
  if (positions.length > 0) lines.push(`Position(s): ${positions.join(", ")}`);
  const levels = allowed(
    input.skillLevels.map((level) => level.trim()).filter(Boolean),
    BASEBALL_LEVELS,
  );
  if (levels.length > 0) lines.push(`Skill level: ${levels.join(", ")}`);
  const start = seasonDate(input.startsOn);
  const end = seasonDate(input.endsOn);
  if (start && end) lines.push(`Dates: ${start} – ${end}`);
  if (
    input.county &&
    COUNTY_NAME.test(input.county.name) &&
    BOARD_STATE.test(input.county.state)
  ) {
    lines.push(`Area: ${input.county.name} Co., ${input.county.state}`);
  }
  const needLink = safeLink(input.needLink, "/board/");
  const unsubscribeUrl = safeLink(input.unsubscribeUrl, "/unsubscribe/");
  lines.push(
    "",
    "Sign in to see this Need. The page does not show a coach's or team's email or phone:",
    ...(needLink ? [needLink] : []),
    "",
    "You get this because Need emails are on for your Player Pool parent account. To stop these emails, use this link:",
    ...(unsubscribeUrl ? [unsubscribeUrl] : []),
    "",
    "The Player Pool team",
  );
  return { subject: PARENT_NEED_ALERT_SUBJECT, text: lines.join("\n") };
}

async function paidOpenPlayerIds(ids: string[], now: Date): Promise<Set<string> | null> {
  if (!paidListingEnforced() || ids.length === 0) return null;
  const db = getDb();
  if (!db) return new Set();
  const rows = await db
    .select({ playerId: subscriptions.playerId })
    .from(subscriptions)
    .where(
      and(
        inArray(subscriptions.playerId, ids),
        isNotNull(subscriptions.paidAt),
        gt(subscriptions.expiresAt, now),
      ),
    );
  return new Set(rows.map((row) => row.playerId));
}

/**
 * Email each opted-in parent with a visible player who matches this Need, once. Claiming the
 * need_alerts row first is what stops a later reassign or edit from sending again. Never throws.
 */
export async function notifyParentsOfOpenNeed(postId: string): Promise<{ sent: number }> {
  try {
    return await deliverParentNeedAlerts(postId);
  } catch (error) {
    console.error("Could not send parent Need alerts", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

async function deliverParentNeedAlerts(postId: string): Promise<{ sent: number }> {
  const db = getDb();
  if (!db || !isPlayerId(postId)) return { sent: 0 };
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
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(eq(boardPosts.id, postId))
    .limit(1);
  const now = new Date();
  if (!post || post.positions.length === 0 || !needVisibleOnBoard(post, now)) return { sent: 0 };
  const [playerRows, sentRows] = await Promise.all([
    db
      .select({
        playerId: players.id,
        parentId: players.parentId,
        ageGroup: players.ageGroup,
        positions: players.positions,
        skillLevels: players.skillLevels,
        state: players.state,
        county: players.county,
        adminTest: players.adminTest,
        paused: players.paused,
        deletedAt: players.deletedAt,
        email: users.email,
        needAlerts: parents.needAlerts,
        token: parents.alertToken,
      })
      .from(players)
      .innerJoin(parents, eq(parents.userId, players.parentId))
      .innerJoin(users, eq(users.id, players.parentId))
      .where(
        and(
          eq(players.ageGroup, post.ageGroup),
          isNull(players.deletedAt),
          eq(players.paused, false),
          eq(players.adminTest, false),
          ne(players.parentId, post.coachId),
        ),
      ),
    db.select({ parentId: needAlerts.parentId }).from(needAlerts).where(eq(needAlerts.postId, postId)),
  ]);
  const openIds = await paidOpenPlayerIds(
    playerRows.map((row) => row.playerId),
    now,
  );
  const sent = new Set(sentRows.map((row) => row.parentId));
  const parentsById = new Map<string, ParentNeedCandidate & { token: string }>();
  for (const row of playerRows) {
    if (!parentsById.has(row.parentId)) {
      parentsById.set(row.parentId, {
        parentId: row.parentId,
        email: row.email,
        needAlerts: row.needAlerts,
        alreadySent: sent.has(row.parentId),
        token: row.token,
      });
    }
  }
  const need: NewPlayerAlertNeed = {
    coachId: post.coachId,
    ageGroup: post.ageGroup,
    positions: post.positions,
    skillLevels: post.skillLevels,
    state: post.state,
    county: post.county,
    closedAt: post.closedAt,
    hiddenAt: post.hiddenAt,
    removedAt: post.removedAt,
    closesOn: post.closesOn,
    endsOn: post.endsOn,
  };
  const decisions = decideParentNeedAlerts({
    need,
    coach: { userId: post.coachId, state: post.coachState, county: post.coachCounty, status: post.coachStatus },
    players: playerRows.map((row) => ({
      ...row,
      listingOpen: openIds === null || openIds.has(row.playerId),
    })),
    parents: [...parentsById.values()],
    now,
  });
  const area = findCounty(post.state, post.county);
  let delivered = 0;
  for (const decision of decisions) {
    const parent = parentsById.get(decision.parentId);
    if (!parent) continue;
    const [claimed] = await db
      .insert(needAlerts)
      .values({ parentId: decision.parentId, postId })
      .onConflictDoNothing()
      .returning({ id: needAlerts.id });
    if (!claimed || !decision.deliver || !parent.email) continue;
    const needLink = absoluteUrl(`/board/${postId}`, siteOrigin());
    const unsubscribeUrl = absoluteUrl(unsubscribePath(parent.token), siteOrigin());
    if (!needLink || !unsubscribeUrl) continue;
    const copy = parentNeedAlertCopy({
      ageGroup: post.ageGroup,
      positions: post.positions,
      skillLevels: post.skillLevels,
      startsOn: post.startsOn,
      endsOn: post.endsOn,
      county: area,
      needLink,
      unsubscribeUrl,
    });
    if (await sendCoachEmail(parent.email, copy, unsubscribeUrl)) delivered += 1;
  }
  return { sent: delivered };
}

/** After a coach is approved, email for each Need of theirs that is now on the board and not yet sent. */
export async function notifyParentsOfCoachNeeds(coachId: string): Promise<{ sent: number }> {
  try {
    const db = getDb();
    if (!db || !coachId) return { sent: 0 };
    const rows = await db
      .select({ id: boardPosts.id })
      .from(boardPosts)
      .where(
        and(
          eq(boardPosts.coachId, coachId),
          isNull(boardPosts.closedAt),
          isNull(boardPosts.hiddenAt),
          isNull(boardPosts.removedAt),
        ),
      );
    let sent = 0;
    for (const row of rows) sent += (await notifyParentsOfOpenNeed(row.id)).sent;
    return { sent };
  } catch (error) {
    console.error("Could not email parents about this coach's Needs", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

/**
 * One-time catch-up match: same age group and within about 45 miles. Position and skill level
 * are not used. The ongoing alert still uses openNeedMatchesPlayer.
 */
export function catchupNeedMatchesPlayer(
  player: { ageGroup: string; state: string; county: string },
  need: { ageGroup: string; state: string; county: string },
  coach: { state: string; county: string },
): boolean {
  if (player.ageGroup !== need.ageGroup) return false;
  const playerCenter = findCounty(player.state, player.county);
  if (!playerCenter) return false;
  const needCenter = findCounty(need.state, need.county) ?? findCounty(coach.state, coach.county);
  if (!needCenter) return false;
  return countiesAreNearby(playerCenter, needCenter);
}

export type ParentNeedCatchupDecision = {
  parentId: string;
  /** False when the parent opted out or has no email. The catch-up does not write a sent-log row for those. */
  deliver: boolean;
};

/**
 * One decision per parent for the catch-up. A parent matches when a visible player shares the
 * Need's age group and is within about 45 miles. Position and skill level are ignored.
 */
export function decideParentNeedCatchup(input: {
  need: NewPlayerAlertNeed;
  coach: { userId: string; state: string; county: string; status: string };
  players: readonly ParentNeedPlayer[];
  parents: readonly ParentNeedCandidate[];
  now?: Date;
}): ParentNeedCatchupDecision[] {
  const now = input.now ?? new Date();
  if (
    !needVisibleOnBoard(
      {
        coachStatus: input.coach.status,
        closedAt: input.need.closedAt,
        hiddenAt: input.need.hiddenAt,
        removedAt: input.need.removedAt,
        closesOn: input.need.closesOn,
        endsOn: input.need.endsOn,
      },
      now,
    )
  ) {
    return [];
  }
  const byParent = new Map<string, ParentNeedPlayer[]>();
  for (const player of input.players) {
    const list = byParent.get(player.parentId);
    if (list) list.push(player);
    else byParent.set(player.parentId, [player]);
  }
  const seen = new Set<string>();
  const decisions: ParentNeedCatchupDecision[] = [];
  for (const parent of input.parents) {
    if (seen.has(parent.parentId) || parent.alreadySent || parent.parentId === input.coach.userId) continue;
    seen.add(parent.parentId);
    const matched = (byParent.get(parent.parentId) ?? []).some(
      (player) => playerVisibleForNeedAlert(player) && catchupNeedMatchesPlayer(player, input.need, input.coach),
    );
    if (!matched) continue;
    decisions.push({
      parentId: parent.parentId,
      deliver: parent.needAlerts && Boolean(parent.email?.trim()),
    });
  }
  return decisions;
}

export const PARENT_NEED_CATCHUP_CONFIRM = "send-parent-need-catchup";

const CATCHUP_COOK_NEED_ID = "6c541912-0751-4303-b829-6440231da777";

function catchupPlace(
  need: { ageGroup: string; state: string; county: string },
  ageGroup: string,
  state: string,
  countyName: string,
): boolean {
  if (need.ageGroup !== ageGroup || need.state.trim().toUpperCase() !== state) return false;
  const county = findCounty(need.state, need.county);
  return county?.state === state && county.name === countyName;
}

/**
 * The three Needs Eric named for the one-time catch-up: 14U pitcher/utility in Sandusky Co., OH,
 * 10U in Montgomery Co., IN, and the 9U utility Need in Cook Co., IL. Nothing else may be open.
 */
export function parentNeedCatchupTargetsMatch(
  needs: readonly { id: string; ageGroup: string; positions: readonly string[]; state: string; county: string }[],
): boolean {
  if (needs.length !== 3) return false;
  const ids = new Set(needs.map((need) => need.id));
  if (ids.size !== 3 || !ids.has(CATCHUP_COOK_NEED_ID)) return false;
  const cook = needs.find((need) => need.id === CATCHUP_COOK_NEED_ID);
  const sandusky = needs.find((need) => catchupPlace(need, "14U", "OH", "Sandusky"));
  const montgomery = needs.find((need) => catchupPlace(need, "10U", "IN", "Montgomery"));
  if (!cook || !sandusky || !montgomery) return false;
  if (cook === sandusky || cook === montgomery || sandusky === montgomery) return false;
  if (!catchupPlace(cook, "9U", "IL", "Cook") || !cook.positions.includes("Utility")) return false;
  return sandusky.positions.includes("Pitcher") && sandusky.positions.includes("Utility");
}

export type ParentNeedCatchupCount = {
  id: string;
  ageGroup: string;
  positions: string[];
  state: string;
  county: string;
  matched: number;
  alreadySent: number;
  optedOut: number;
  noEmail: number;
  wouldSend: number;
  sent: number;
  failed: number;
  error?: boolean;
};

export type ParentNeedCatchupReport =
  | { ok: true; dryRun: boolean; needs: ParentNeedCatchupCount[]; skipped: string[] }
  | { ok: false; error: string };

/**
 * One-time catch-up for Needs that are already on the board. Dry-run counts only.
 * A real send writes the need_alerts row only after the email succeeds, so a failure can be retried
 * and a success is not sent again by this catch-up or by the ongoing alert.
 * Counts only. No names, emails, or coach contact.
 */
export async function runParentNeedCatchup(input: {
  dryRun: boolean;
  ids?: readonly string[];
}): Promise<ParentNeedCatchupReport> {
  const ids = [...new Set((input.ids ?? []).map((id) => id.trim()).filter(Boolean))];
  if (!input.dryRun && ids.length === 0) {
    return { ok: false, error: "Name the Need ids to send." };
  }
  if (ids.length > 10) return { ok: false, error: "Name at most 10 Needs." };
  const invalid = ids.filter((id) => !isPlayerId(id));
  const validIds = ids.filter((id) => isPlayerId(id));
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured." };
  const now = new Date();
  const today = indianaToday(now);
  const filters = [
    isNull(boardPosts.closedAt),
    isNull(boardPosts.hiddenAt),
    isNull(boardPosts.removedAt),
    gte(boardPosts.closesOn, today),
    gte(boardPosts.endsOn, today),
    eq(coaches.status, "approved"),
  ];
  if (validIds.length > 0) filters.push(inArray(boardPosts.id, validIds));
  let posts: {
    id: string;
    coachId: string;
    ageGroup: string;
    positions: string[];
    skillLevels: string[];
    state: string;
    county: string;
    startsOn: string;
    endsOn: string;
    closesOn: string;
    closedAt: Date | null;
    hiddenAt: Date | null;
    removedAt: Date | null;
    coachStatus: string;
    coachState: string;
    coachCounty: string;
  }[];
  try {
    posts = await db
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
      })
      .from(boardPosts)
      .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
      .where(and(...filters));
  } catch (error) {
    console.error("Parent Need catch-up could not list Needs", error instanceof Error ? error.name : "");
    return { ok: false, error: "Could not list open Needs." };
  }
  const open = posts.filter((post) => needVisibleOnBoard(post, now));
  const openIds = new Set(open.map((post) => post.id));
  const skipped = [...invalid, ...validIds.filter((id) => !openIds.has(id))];
  const needs: ParentNeedCatchupCount[] = [];
  for (const post of open) {
    try {
      needs.push(await catchupOneNeed(db, post, input.dryRun, now));
    } catch (error) {
      console.error("Parent Need catch-up failed for one Need", error instanceof Error ? error.name : "");
      needs.push({
        id: post.id,
        ageGroup: post.ageGroup,
        positions: post.positions,
        state: post.state,
        county: post.county,
        matched: 0,
        alreadySent: 0,
        optedOut: 0,
        noEmail: 0,
        wouldSend: 0,
        sent: 0,
        failed: 0,
        error: true,
      });
    }
  }
  return { ok: true, dryRun: input.dryRun, needs, skipped };
}

async function catchupOneNeed(
  db: NonNullable<ReturnType<typeof getDb>>,
  post: {
    id: string;
    coachId: string;
    ageGroup: string;
    positions: string[];
    skillLevels: string[];
    state: string;
    county: string;
    startsOn: string;
    endsOn: string;
    closesOn: string;
    closedAt: Date | null;
    hiddenAt: Date | null;
    removedAt: Date | null;
    coachStatus: string;
    coachState: string;
    coachCounty: string;
  },
  dryRun: boolean,
  now: Date,
): Promise<ParentNeedCatchupCount> {
  const [playerRows, sentRows] = await Promise.all([
    db
      .select({
        playerId: players.id,
        parentId: players.parentId,
        ageGroup: players.ageGroup,
        positions: players.positions,
        skillLevels: players.skillLevels,
        state: players.state,
        county: players.county,
        adminTest: players.adminTest,
        paused: players.paused,
        deletedAt: players.deletedAt,
        email: users.email,
        needAlerts: parents.needAlerts,
        token: parents.alertToken,
      })
      .from(players)
      .innerJoin(parents, eq(parents.userId, players.parentId))
      .innerJoin(users, eq(users.id, players.parentId))
      .where(
        and(
          eq(players.ageGroup, post.ageGroup),
          isNull(players.deletedAt),
          eq(players.paused, false),
          eq(players.adminTest, false),
          ne(players.parentId, post.coachId),
        ),
      ),
    db.select({ parentId: needAlerts.parentId }).from(needAlerts).where(eq(needAlerts.postId, post.id)),
  ]);
  const openIds = await paidOpenPlayerIds(
    playerRows.map((row) => row.playerId),
    now,
  );
  const sent = new Set(sentRows.map((row) => row.parentId));
  const parentsById = new Map<string, ParentNeedCandidate & { token: string }>();
  for (const row of playerRows) {
    if (!parentsById.has(row.parentId)) {
      parentsById.set(row.parentId, {
        parentId: row.parentId,
        email: row.email,
        needAlerts: row.needAlerts,
        alreadySent: sent.has(row.parentId),
        token: row.token,
      });
    }
  }
  const need: NewPlayerAlertNeed = {
    coachId: post.coachId,
    ageGroup: post.ageGroup,
    positions: post.positions,
    skillLevels: post.skillLevels,
    state: post.state,
    county: post.county,
    closedAt: post.closedAt,
    hiddenAt: post.hiddenAt,
    removedAt: post.removedAt,
    closesOn: post.closesOn,
    endsOn: post.endsOn,
  };
  const coach = { userId: post.coachId, state: post.coachState, county: post.coachCounty, status: post.coachStatus };
  const playerViews = playerRows.map((row) => ({
    ...row,
    listingOpen: openIds === null || openIds.has(row.playerId),
  }));
  const byParent = new Map<string, ParentNeedPlayer[]>();
  for (const player of playerViews) {
    const list = byParent.get(player.parentId);
    if (list) list.push(player);
    else byParent.set(player.parentId, [player]);
  }
  let alreadySent = 0;
  for (const parent of parentsById.values()) {
    if (!parent.alreadySent || parent.parentId === post.coachId) continue;
    const matched = (byParent.get(parent.parentId) ?? []).some(
      (player) => playerVisibleForNeedAlert(player) && catchupNeedMatchesPlayer(player, need, coach),
    );
    if (matched) alreadySent += 1;
  }
  const decisions = decideParentNeedCatchup({
    need,
    coach,
    players: playerViews,
    parents: [...parentsById.values()],
    now,
  });
  let optedOut = 0;
  let noEmail = 0;
  let wouldSend = 0;
  for (const decision of decisions) {
    const parent = parentsById.get(decision.parentId);
    if (!parent) continue;
    if (decision.deliver) wouldSend += 1;
    else if (!parent.needAlerts) optedOut += 1;
    else noEmail += 1;
  }
  let delivered = 0;
  let failed = 0;
  if (!dryRun) {
    const area = findCounty(post.state, post.county);
    for (const decision of decisions) {
      if (!decision.deliver) continue;
      const parent = parentsById.get(decision.parentId);
      if (!parent?.email) continue;
      const [claimed] = await db
        .insert(needAlerts)
        .values({ parentId: decision.parentId, postId: post.id })
        .onConflictDoNothing()
        .returning({ id: needAlerts.id });
      if (!claimed) continue;
      const needLink = absoluteUrl(`/board/${post.id}`, siteOrigin());
      const unsubscribeUrl = absoluteUrl(unsubscribePath(parent.token), siteOrigin());
      const sentOk =
        needLink !== null &&
        unsubscribeUrl !== null &&
        (await sendCoachEmail(
          parent.email,
          parentNeedAlertCopy({
            ageGroup: post.ageGroup,
            positions: post.positions,
            skillLevels: post.skillLevels,
            startsOn: post.startsOn,
            endsOn: post.endsOn,
            county: area,
            needLink,
            unsubscribeUrl,
          }),
          unsubscribeUrl,
        ));
      if (sentOk) {
        delivered += 1;
        continue;
      }
      failed += 1;
      try {
        await db.delete(needAlerts).where(eq(needAlerts.id, claimed.id));
      } catch (error) {
        console.error("Parent Need catch-up could not release a failed send", error instanceof Error ? error.name : "");
      }
    }
  }
  return {
    id: post.id,
    ageGroup: post.ageGroup,
    positions: post.positions,
    state: post.state,
    county: post.county,
    matched: alreadySent + decisions.length,
    alreadySent,
    optedOut,
    noEmail,
    wouldSend,
    sent: delivered,
    failed,
  };
}

/** One-click unsubscribe from the emailed link. True when a parent matched the token. */
export async function unsubscribeParentNeedAlertsByToken(token: string): Promise<boolean> {
  const db = getDb();
  if (!db || !isAlertToken(token)) return false;
  const [row] = await db
    .update(parents)
    .set({ needAlerts: false })
    .where(eq(parents.alertToken, token))
    .returning({ id: parents.userId });
  return Boolean(row);
}

export async function setParentNeedAlerts(parentId: string, enabled: boolean): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db.update(parents).set({ needAlerts: enabled }).where(eq(parents.userId, parentId));
}

export type OpenNeedForNewPlayer = {
  id: string;
  need: NewPlayerAlertNeed;
  coach: { userId: string; state: string; county: string; status: string };
  /** True when this parent already has a sent-log row for this Need. */
  alreadySent: boolean;
  startsOn: string;
  endsOn: string;
};

/**
 * Open Needs to email this parent about after they add a player. Same match as a coach
 * new-player alert: age group, a shared position ("Utility" on either side matches any
 * non-empty position list), skill level when the Need lists one, and
 * county centers within NEARBY_MILES. TEST profiles and listings coaches cannot see are skipped.
 * One decision per Need. Opted-out parents stay in the list with deliver false so the sent-log
 * is written once. A Need already in the sent-log is left out.
 */
export function selectNeedsForNewPlayerParentAlert(input: {
  player: ParentNeedPlayer;
  parent: ParentNeedCandidate;
  needs: readonly OpenNeedForNewPlayer[];
  now?: Date;
}): { postId: string; deliver: boolean }[] {
  if (!playerVisibleForNeedAlert(input.player)) return [];
  const now = input.now ?? new Date();
  const seen = new Set<string>();
  const chosen: { postId: string; deliver: boolean }[] = [];
  for (const row of input.needs) {
    if (seen.has(row.id)) continue;
    const [decision] = decideParentNeedAlerts({
      need: row.need,
      coach: row.coach,
      players: [input.player],
      parents: [{ ...input.parent, alreadySent: row.alreadySent }],
      now,
    });
    if (!decision) continue;
    seen.add(row.id);
    chosen.push({ postId: row.id, deliver: decision.deliver });
  }
  return chosen;
}

/**
 * After a player listing is created, email that parent about each open Need the player matches,
 * at most once per Need. Uses the same copy as the Need-goes-live alert. Never throws.
 */
export async function notifyParentOfMatchingOpenNeeds(playerId: string): Promise<{ sent: number }> {
  try {
    return await deliverParentAlertsForNewPlayer(playerId);
  } catch (error) {
    console.error(
      "Could not send parent Need alerts for a new player",
      error instanceof Error ? error.name : "",
    );
    return { sent: 0 };
  }
}

async function deliverParentAlertsForNewPlayer(playerId: string): Promise<{ sent: number }> {
  const db = getDb();
  if (!db || !isPlayerId(playerId)) return { sent: 0 };
  const [player] = await db
    .select({
      id: players.id,
      parentId: players.parentId,
      ageGroup: players.ageGroup,
      positions: players.positions,
      skillLevels: players.skillLevels,
      state: players.state,
      county: players.county,
      adminTest: players.adminTest,
      paused: players.paused,
      deletedAt: players.deletedAt,
    })
    .from(players)
    .where(eq(players.id, playerId))
    .limit(1);
  if (!player) return { sent: 0 };
  const listingOpen = await listingOpenForCoaches(player);
  if (!playerVisibleForNeedAlert({ ...player, listingOpen })) return { sent: 0 };
  const [parent] = await db
    .select({
      email: users.email,
      needAlerts: parents.needAlerts,
      token: parents.alertToken,
    })
    .from(parents)
    .innerJoin(users, eq(users.id, parents.userId))
    .where(eq(parents.userId, player.parentId))
    .limit(1);
  if (!parent) return { sent: 0 };
  const now = new Date();
  const today = indianaToday(now);
  const posts = await db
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
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(
      and(
        eq(boardPosts.ageGroup, player.ageGroup),
        isNull(boardPosts.closedAt),
        isNull(boardPosts.hiddenAt),
        isNull(boardPosts.removedAt),
        gte(boardPosts.closesOn, today),
        gte(boardPosts.endsOn, today),
        eq(coaches.status, "approved"),
      ),
    );
  if (posts.length === 0) return { sent: 0 };
  const sentRows = await db
    .select({ postId: needAlerts.postId })
    .from(needAlerts)
    .where(and(eq(needAlerts.parentId, player.parentId), inArray(needAlerts.postId, posts.map((post) => post.id))));
  const sent = new Set(sentRows.map((row) => row.postId));
  const choices = selectNeedsForNewPlayerParentAlert({
    player: { ...player, listingOpen },
    parent: {
      parentId: player.parentId,
      email: parent.email,
      needAlerts: parent.needAlerts,
      alreadySent: false,
    },
    needs: posts.map((post) => ({
      id: post.id,
      alreadySent: sent.has(post.id),
      startsOn: post.startsOn,
      endsOn: post.endsOn,
      coach: {
        userId: post.coachId,
        state: post.coachState,
        county: post.coachCounty,
        status: post.coachStatus,
      },
      need: {
        coachId: post.coachId,
        ageGroup: post.ageGroup,
        positions: post.positions,
        skillLevels: post.skillLevels,
        state: post.state,
        county: post.county,
        closedAt: post.closedAt,
        hiddenAt: post.hiddenAt,
        removedAt: post.removedAt,
        closesOn: post.closesOn,
        endsOn: post.endsOn,
      },
    })),
    now,
  });
  const byId = new Map(posts.map((post) => [post.id, post]));
  let delivered = 0;
  for (const choice of choices) {
    const post = byId.get(choice.postId);
    if (!post) continue;
    const [claimed] = await db
      .insert(needAlerts)
      .values({ parentId: player.parentId, postId: post.id })
      .onConflictDoNothing()
      .returning({ id: needAlerts.id });
    if (!claimed || !choice.deliver || !parent.email) continue;
    const needLink = absoluteUrl(`/board/${post.id}`, siteOrigin());
    const unsubscribeUrl = absoluteUrl(unsubscribePath(parent.token), siteOrigin());
    if (!needLink || !unsubscribeUrl) continue;
    const copy = parentNeedAlertCopy({
      ageGroup: post.ageGroup,
      positions: post.positions,
      skillLevels: post.skillLevels,
      startsOn: post.startsOn,
      endsOn: post.endsOn,
      county: findCounty(post.state, post.county),
      needLink,
      unsubscribeUrl,
    });
    if (await sendCoachEmail(parent.email, copy, unsubscribeUrl)) delivered += 1;
  }
  return { sent: delivered };
}
