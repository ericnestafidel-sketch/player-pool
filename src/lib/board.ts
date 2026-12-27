import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { boardPosts, boardReports, coaches, needAlerts, users } from "@/db/schema";
import { settleCoachNeedPayouts } from "@/lib/affiliate-store";
import { noteReferralNeedEnded, noteReferralNeedPosted } from "@/lib/referral";
import { getDb } from "@/db";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS, boardAgeOptions } from "@/lib/coach-options";
import { isLaunchState, launchStateMessage, launchStates } from "@/lib/launch";
import {
  boardFieldError,
  boardNeedLine,
  boardNeedState,
  boardNeedTitle,
  boardNoteError,
  boardSchedule,
  closeInstant,
  indianaToday,
  INACTIVE_NEED_DAYS,
  neededByError,
  needStillOpen,
  normalizeNeedSkillLevels,
  shiftIsoDate,
  sortBoardPosts,
  type NeedState,
} from "@/lib/board-rules";
import { toPublicCoach, type PublicCoach } from "@/lib/coach-profile";
import { BOARD_STATE_NAMES, canonicalCounty, isBoardState, type BoardState } from "@/lib/counties";
import { selectIndianapolis12uNeeds } from "@/lib/indy-12u";
import { notifyParentsOfOpenNeed } from "@/lib/parent-need-alert";
import { deliverNeedPostedConfirmation } from "@/lib/need-lifecycle";
import { openNeedMatchesPlayer } from "@/lib/new-player-alert";
import { isPlayerId } from "@/lib/player-access";
import type { Viewer } from "@/lib/viewer";

export type BoardPostView = {
  id: string;
  coachId: string;
  teamName: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  eventName: string | null;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  closesOn: string;
  neededBy: string | null;
  fillIn: boolean;
  pickupEvent: string | null;
  spotsFilled: number;
  summary: string;
  /** open, or filled (coach closed it) or closed (past its close or end date). Not open = greyed out. */
  needState: NeedState;
  notes: string | null;
  expiresAt: Date;
  createdAt: Date;
  closedAt: Date | null;
  coach: PublicCoach;
  mine: boolean;
};

type PostRow = {
  id: string;
  coachId: string;
  teamName: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  eventName: string | null;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  closesOn: string;
  neededBy: string | null;
  fillIn: boolean;
  pickupEvent: string | null;
  spotsFilled: number;
  notes: string | null;
  expiresAt: Date;
  createdAt: Date;
  closedAt: Date | null;
  coachTeamName: string;
  organization: string;
  agesCoached: string;
  yearsExperience: number | null;
  status: "pending" | "approved" | "denied" | "suspended";
  foundingCoach: boolean;
  foundingNumber: number | null;
};

const columns = {
  id: boardPosts.id,
  coachId: boardPosts.coachId,
  teamName: boardPosts.teamName,
  ageGroup: boardPosts.ageGroup,
  positions: boardPosts.positions,
  skillLevels: boardPosts.skillLevels,
  county: boardPosts.county,
  state: boardPosts.state,
  eventName: boardPosts.eventName,
  startsOn: boardPosts.startsOn,
  endsOn: boardPosts.endsOn,
  playersNeeded: boardPosts.playersNeeded,
  closesOn: boardPosts.closesOn,
  neededBy: boardPosts.neededBy,
  fillIn: boardPosts.fillIn,
  pickupEvent: boardPosts.pickupEvent,
  spotsFilled: boardPosts.spotsFilled,
  notes: boardPosts.notes,
  expiresAt: boardPosts.expiresAt,
  createdAt: boardPosts.createdAt,
  closedAt: boardPosts.closedAt,
  coachTeamName: coaches.teamName,
  organization: coaches.organization,
  agesCoached: coaches.agesCoached,
  yearsExperience: coaches.yearsExperience,
  status: coaches.status,
  foundingCoach: coaches.foundingCoach,
  foundingNumber: coaches.foundingNumber,
};

export type BoardGate = "ok" | "verify-email" | "finish-setup" | "pending";

/** Why this signed-in person cannot open the board. Approved coaches and verified parents are ok. */
export function boardGate(viewer: Viewer): BoardGate {
  if (viewer.role === "admin") return "ok";
  if (!viewer.emailVerified) return "verify-email";
  if (viewer.role === null) return "finish-setup";
  if (viewer.role === "parent") return "ok";
  if (viewer.role === "coach" && viewer.coachStatus === "approved") return "ok";
  if (viewer.role === "coach") return "pending";
  return "finish-setup";
}

export function canReadBoard(viewer: Viewer): boolean {
  return boardGate(viewer) === "ok";
}

export function canPostBoard(viewer: Viewer): boolean {
  return viewer.role === "coach" && viewer.coachStatus === "approved" && viewer.emailVerified;
}

/** TEST labels and admin accounts stay off public counts, the ticker, and homepage cards. */
function publicNeedCoachConditions() {
  return and(
    ne(users.role, "admin"),
    sql`${coaches.fullName} !~* '^test\\y'`,
    sql`${coaches.teamName} !~* '^test\\y'`,
    sql`${boardPosts.teamName} !~* '^test\\y'`,
  );
}

function openConditions(now: Date) {
  const today = indianaToday(now);
  return and(
    isNull(boardPosts.closedAt),
    isNull(boardPosts.hiddenAt),
    isNull(boardPosts.removedAt),
    gte(boardPosts.closesOn, today),
    gte(boardPosts.endsOn, today),
    eq(coaches.status, "approved"),
    publicNeedCoachConditions(),
  );
}

/** Core IN/IL/OH Needs only. Pickup Needs stay on the board with a badge and out of the core count. */
function coreNeedOnly() {
  return isNull(boardPosts.pickupEvent);
}

/**
 * Filled or past-close Needs from the last INACTIVE_NEED_DAYS days. Same privacy rules as an open Need:
 * hidden, removed, and not-approved-coach posts never show.
 */
function recentInactiveConditions(now: Date) {
  const today = indianaToday(now);
  const cutoffDate = shiftIsoDate(today, -INACTIVE_NEED_DAYS);
  const cutoffInstant = new Date(now.getTime() - INACTIVE_NEED_DAYS * 24 * 60 * 60 * 1000);
  return and(
    isNull(boardPosts.hiddenAt),
    isNull(boardPosts.removedAt),
    eq(coaches.status, "approved"),
    or(
      and(isNotNull(boardPosts.closedAt), gte(boardPosts.closedAt, cutoffInstant)),
      and(
        isNull(boardPosts.closedAt),
        gte(boardPosts.closesOn, cutoffDate),
        or(lt(boardPosts.closesOn, today), lt(boardPosts.endsOn, today)),
      ),
    ),
  );
}

/** A Need is deleted 90 days after a coach closes it, or 90 days after its close date. */
export const NEED_RETENTION_DAYS = 90;

export async function purgeExpiredNeeds(now = new Date()): Promise<void> {
  const db = getDb();
  if (!db) return;
  const cutoffDate = shiftIsoDate(indianaToday(now), -NEED_RETENTION_DAYS);
  const cutoffInstant = new Date(now.getTime() - NEED_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await db.delete(boardPosts).where(
    or(
      and(isNotNull(boardPosts.closedAt), lt(boardPosts.closedAt, cutoffInstant)),
      lt(boardPosts.closesOn, cutoffDate),
    ),
  );
}

export async function countOpenNeeds(now = new Date()): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  await purgeExpiredNeeds(now);
  const states = launchStates();
  if (states.length === 0) return 0;
  const [row] = await db
    .select({ total: count() })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(and(openConditions(now), coreNeedOnly(), inArray(boardPosts.state, states)));
  return Number(row?.total ?? 0);
}

/**
 * Count of distinct teams with an open Need that matches this draft player.
 * Uses the same age, position, skill, and ~45-mile county rule as coach alerts.
 * Returns a count only — no coach or team identity.
 */
export async function countNearbyMatchingNeeds(
  player: {
    ageGroup: string;
    positions: readonly string[];
    skillLevels: readonly string[];
    state: string;
    county: string;
  },
  now = new Date(),
): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  await purgeExpiredNeeds(now);
  const states = launchStates();
  if (states.length === 0) return 0;
  const rows = await db
    .select({
      coachId: boardPosts.coachId,
      ageGroup: boardPosts.ageGroup,
      positions: boardPosts.positions,
      skillLevels: boardPosts.skillLevels,
      county: boardPosts.county,
      state: boardPosts.state,
      closedAt: boardPosts.closedAt,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
      closesOn: boardPosts.closesOn,
      endsOn: boardPosts.endsOn,
      coachState: coaches.state,
      coachCounty: coaches.county,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(and(openConditions(now), coreNeedOnly(), inArray(boardPosts.state, states)));
  const teams = new Set<string>();
  for (const row of rows) {
    const matched = openNeedMatchesPlayer(
      player,
      {
        coachId: row.coachId,
        ageGroup: row.ageGroup,
        positions: row.positions,
        skillLevels: row.skillLevels,
        state: row.state,
        county: row.county,
        closedAt: row.closedAt,
        hiddenAt: row.hiddenAt,
        removedAt: row.removedAt,
        closesOn: row.closesOn,
        endsOn: row.endsOn,
      },
      { state: row.coachState, county: row.coachCounty },
      now,
    );
    if (matched) teams.add(row.coachId);
  }
  return teams.size;
}

/** The state filter on the public board. "" is All states. */
export type PublicStateFilter = "" | BoardState;

/** Reads the ?state= value. Anything that is not IN, IL, or OH is All states. */
export function parseStateFilter(raw: string | string[] | undefined): PublicStateFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase() ?? "";
  return isBoardState(value) ? value : "";
}

export function stateFilterLabel(filter: PublicStateFilter): string {
  return filter ? BOARD_STATE_NAMES[filter] : "All states";
}

/**
 * What a signed-out visitor may see for one open Need: the nine structured fields and nothing else.
 * No id, no team or coach, no contact, no town, no approval status.
 */
export type PublicNeed = {
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  /** Official county name, or null when the stored county is not a real county in that state. */
  county: string | null;
  state: string;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  /** Spring, Summer, or Fall plus the year, from the start date. */
  season: string;
  /** The coach's note, or null when there is none or it fails today's note check (older Needs). */
  note: string | null;
  pickupEvent?: string | null;
};

/** Spring is Nov 1 to May 31, Summer Jun 1 to Aug 31, Fall Sep 1 to Oct 31, same as the site's seasons. */
export function seasonLabelForDate(startsOn: string): string {
  const [year, month] = startsOn.split("-").map(Number);
  if (!year || !month) return "";
  if (month >= 11) return "Spring " + (year + 1);
  if (month <= 5) return "Spring " + year;
  if (month <= 8) return "Summer " + year;
  return "Fall " + year;
}

export function toPublicNeed(row: {
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  notes: string | null;
  pickupEvent?: string | null;
}): PublicNeed {
  const note = row.notes?.trim() ?? "";
  return {
    ageGroup: row.ageGroup,
    positions: [...row.positions],
    skillLevels: [...row.skillLevels],
    county: canonicalCounty(row.state, row.county),
    state: row.state,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    playersNeeded: row.playersNeeded,
    season: seasonLabelForDate(row.startsOn),
    note: note && boardNoteError(note) === null ? note : null,
    pickupEvent: row.pickupEvent ?? null,
  };
}

/**
 * Open Needs for the public board, optionally one state. Selects only the public columns.
 * Skill level is not a filter: a Need with an empty skillLevels list is included.
 */
export async function listPublicNeeds(filter: PublicStateFilter, now = new Date()): Promise<PublicNeed[]> {
  const db = getDb();
  if (!db) return [];
  await purgeExpiredNeeds(now);
  const states = launchStates().filter((code) => !filter || code === filter);
  if (states.length === 0) return [];
  const rows = await db
    .select({
      ageGroup: boardPosts.ageGroup,
      positions: boardPosts.positions,
      skillLevels: boardPosts.skillLevels,
      county: boardPosts.county,
      state: boardPosts.state,
      startsOn: boardPosts.startsOn,
      endsOn: boardPosts.endsOn,
      playersNeeded: boardPosts.playersNeeded,
      notes: boardPosts.notes,
      pickupEvent: boardPosts.pickupEvent,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(
      and(
        openConditions(now),
        filter
          ? and(coreNeedOnly(), inArray(boardPosts.state, states))
          : or(and(coreNeedOnly(), inArray(boardPosts.state, states)), eq(boardPosts.pickupEvent, "cooperstown-july14")),
      ),
    )
    .orderBy(desc(boardPosts.createdAt));
  return rows.map(toPublicNeed);
}

/** Slim public fields for the homepage ticker and Needed soon cards. No team, coach, town, or contact. */
export type OpenNeedHighlight = {
  id: string;
  ageGroup: string;
  county: string | null;
  state: string;
  playersNeeded: number;
  positions: string[];
  startsOn: string;
  neededBy: string | null;
  fillIn: boolean;
  createdAt: Date;
};

/** Latest open Needs for the ticker and homepage cards. Same open/public filters as /board. */
export async function listOpenNeedHighlights(now = new Date()): Promise<OpenNeedHighlight[]> {
  const db = getDb();
  if (!db) return [];
  await purgeExpiredNeeds(now);
  const states = launchStates();
  if (states.length === 0) return [];
  const rows = await db
    .select({
      id: boardPosts.id,
      ageGroup: boardPosts.ageGroup,
      county: boardPosts.county,
      state: boardPosts.state,
      playersNeeded: boardPosts.playersNeeded,
      positions: boardPosts.positions,
      startsOn: boardPosts.startsOn,
      neededBy: boardPosts.neededBy,
      fillIn: boardPosts.fillIn,
      createdAt: boardPosts.createdAt,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(and(openConditions(now), coreNeedOnly(), inArray(boardPosts.state, states)))
    .orderBy(desc(boardPosts.createdAt));
  return rows.map((row) => ({
    id: row.id,
    ageGroup: row.ageGroup,
    county: canonicalCounty(row.state, row.county),
    state: row.state,
    playersNeeded: row.playersNeeded,
    positions: [...row.positions],
    startsOn: row.startsOn,
    neededBy: row.neededBy,
    fillIn: Boolean(row.fillIn),
    createdAt: row.createdAt,
  }));
}

/**
 * The signed-in board filters by state only. There is no skill-level filter, so a Need with no
 * skill level stays on the list when All states is selected and when its state is selected.
 */
export function visibleBoardPosts<T extends { state: string }>(posts: readonly T[], state: PublicStateFilter): T[] {
  if (!state) return [...posts];
  return posts.filter((post) => post.state === state);
}

/**
 * Open 12U Needs in the nine-county Indianapolis metro, soonest start first, at most five.
 * Reads the same public rows as the public board, so it has the same nine fields and nothing else.
 */
export async function listIndianapolis12uNeeds(now = new Date()): Promise<PublicNeed[]> {
  return selectIndianapolis12uNeeds(await listPublicNeeds("IN", now));
}

export async function listBoardPosts(viewer: Viewer, now = new Date()): Promise<BoardPostView[]> {
  if (!canReadBoard(viewer)) return [];
  const db = getDb();
  if (!db) return [];
  await purgeExpiredNeeds(now);
  const rows = await db
    .select(columns)
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(or(openConditions(now), recentInactiveConditions(now)))
    .orderBy(desc(boardPosts.createdAt));
  return sortBoardPosts(rows.map((row) => toView(row, viewer.userId, now)));
}

export async function loadBoardPost(viewer: Viewer, id: string, now = new Date()): Promise<BoardPostView | null> {
  if (!canReadBoard(viewer) || !isPlayerId(id)) return null;
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({
      ...columns,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(eq(boardPosts.id, id))
    .limit(1);
  if (!row || row.removedAt) return null;
  const owner = row.coachId === viewer.userId;
  const visible =
    !row.hiddenAt && !row.closedAt && needStillOpen(row.closesOn, row.endsOn, now) && row.status === "approved";
  if (!visible && !owner && viewer.role !== "admin") return null;
  return toView(row, viewer.userId, now);
}

function toView(row: PostRow, viewerId: string, now: Date): BoardPostView {
  return {
    id: row.id,
    coachId: row.coachId,
    teamName: row.teamName,
    ageGroup: row.ageGroup,
    positions: row.positions,
    skillLevels: row.skillLevels,
    county: row.county,
    state: row.state,
    eventName: row.eventName,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    playersNeeded: row.playersNeeded,
    closesOn: row.closesOn,
    neededBy: row.neededBy,
    fillIn: Boolean(row.fillIn),
    pickupEvent: row.pickupEvent ?? null,
    spotsFilled: row.spotsFilled ?? 0,
    summary: boardNeedLine(row),
    needState: boardNeedState(row, now),
    notes: row.notes,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    closedAt: row.closedAt,
    coach: toPublicCoach({
      teamName: row.coachTeamName,
      organization: row.organization,
      agesCoached: row.agesCoached,
      yearsExperience: row.yearsExperience,
      status: row.status,
      foundingCoach: row.foundingCoach,
      foundingNumber: row.foundingNumber,
    }),
    mine: row.coachId === viewerId,
  };
}

export type BoardInput = {
  teamName: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  state: string;
  county: string;
  eventName: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: string;
  notes: string;
  neededBy: string;
  fillIn: boolean;
  pickupEvent?: string;
  spotsFilled?: string;
};

export async function saveBoardPost(
  viewer: Viewer,
  input: BoardInput,
  postId?: string,
  now = new Date(),
  options: { postedByAdmin?: boolean } = {},
): Promise<{ ok: true; id: string } | { ok: false; error?: string; fieldErrors: Record<string, string> }> {
  if (!canPostBoard(viewer)) return { ok: false, error: "Only an approved coach can post.", fieldErrors: {} };
  const db = getDb();
  // Editing an older post: its saved age (for example "13U+") stays allowed, so saving other changes
  // does not fail on the age. New posts only accept 8U–17U.
  let existingAge: string | null = null;
  if (postId) {
    if (!isPlayerId(postId)) return { ok: false, error: "That post is not available.", fieldErrors: {} };
    if (!db) return { ok: false, error: "Database is not configured yet.", fieldErrors: {} };
    const [existing] = await db
      .select({ ageGroup: boardPosts.ageGroup })
      .from(boardPosts)
      .where(and(eq(boardPosts.id, postId), eq(boardPosts.coachId, viewer.userId), isNull(boardPosts.removedAt)))
      .limit(1);
    if (!existing) return { ok: false, error: "That post is not available.", fieldErrors: {} };
    existingAge = existing.ageGroup;
  }
  const pickupEvent = input.pickupEvent?.trim() === "cooperstown-july14" ? "cooperstown-july14" : "";
  let pickupCoach = false;
  if (pickupEvent && db) {
    const [coachRow] = await db
      .select({ pickupCoach: coaches.pickupCoach })
      .from(coaches)
      .where(eq(coaches.userId, viewer.userId))
      .limit(1);
    pickupCoach = Boolean(coachRow?.pickupCoach);
  }
  if (pickupEvent && !pickupCoach) {
    return { ok: false, error: "Only the approved Cooperstown Pickup coach can post that Need.", fieldErrors: {} };
  }
  const errors = boardFieldError({
    ...input,
    ageLabels: boardAgeOptions(existingAge),
    levelLabels: [...BASEBALL_LEVELS],
    positionLabels: [...BASEBALL_POSITIONS],
    allowAnyUsState: Boolean(pickupEvent),
  });
  if (!pickupEvent && !isLaunchState(input.state)) errors.state = launchStateMessage();
  const schedule = boardSchedule(input);
  Object.assign(errors, schedule.errors);
  const neededByProblem = neededByError(input.neededBy);
  if (neededByProblem) errors.neededBy = neededByProblem;
  if (Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  if (!db) return { ok: false, error: "Database is not configured yet.", fieldErrors: {} };
  const values = {
    teamName: input.teamName.trim(),
    ageGroup: input.ageGroup,
    positions: input.positions,
    skillLevels: normalizeNeedSkillLevels(input.skillLevels),
    state: input.state.toUpperCase(),
    county: canonicalCounty(input.state, input.county) ?? input.county.trim(),
    eventName: input.eventName.trim() || null,
    startsOn: input.startsOn.trim(),
    endsOn: input.endsOn.trim(),
    playersNeeded: schedule.playersNeeded,
    closesOn: schedule.closesOn,
    neededBy: input.neededBy.trim() || null,
    fillIn: Boolean(input.fillIn),
    pickupEvent: pickupEvent || null,
    spotsFilled: pickupEvent ? Math.max(0, Math.trunc(Number(input.spotsFilled ?? "0") || 0)) : 0,
    neededThrough: input.endsOn.trim(),
    notes: input.notes.trim() || null,
    expiresAt: closeInstant(schedule.closesOn),
    updatedAt: now,
  };
  if (postId) {
    const [updated] = await db
      .update(boardPosts)
      .set(values)
      .where(and(eq(boardPosts.id, postId), eq(boardPosts.coachId, viewer.userId), isNull(boardPosts.removedAt)))
      .returning({ id: boardPosts.id });
    if (!updated) return { ok: false, error: "That post is not available.", fieldErrors: {} };
    return { ok: true, id: updated.id };
  }
  const [created] = await db
    .insert(boardPosts)
    .values({
        ...values,
        coachId: viewer.userId,
        // Only named for admin-posted Needs, so a normal coach post never depends on the new column.
        ...(options.postedByAdmin ? { postedByAdminAt: now } : {}),
      })
    .returning({ id: boardPosts.id });
  if (!created) return { ok: false, error: "Could not save the post.", fieldErrors: {} };
  await noteReferralNeedPosted(viewer.userId, created.id, now);
  await settleCoachNeedPayouts(viewer.userId);
  await deliverNeedPostedConfirmation({
    coachId: viewer.userId,
    postId: created.id,
    title: boardNeedTitle({ ageGroup: values.ageGroup, positions: values.positions }),
    closesOn: values.closesOn,
  });
  // Coach posts and POST /api/admin/needs (and the admin form) both save here. Editing a Need does not.
  try {
    await notifyParentsOfOpenNeed(created.id);
  } catch (error) {
    console.error("Could not notify parents about a Need", error instanceof Error ? error.name : "");
  }
  return { ok: true, id: created.id };
}

export async function unreadNeedAlertCount(parentId: string): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  const [row] = await db
    .select({ total: count() })
    .from(needAlerts)
    .where(and(eq(needAlerts.parentId, parentId), isNull(needAlerts.readAt)));
  return Number(row?.total ?? 0);
}

export async function markNeedAlertsRead(parentId: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db
    .update(needAlerts)
    .set({ readAt: new Date() })
    .where(and(eq(needAlerts.parentId, parentId), isNull(needAlerts.readAt)));
}

export async function closeBoardPost(viewer: Viewer, postId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canPostBoard(viewer) || !isPlayerId(postId)) return { ok: false, error: "That post is not available." };
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [updated] = await db
    .update(boardPosts)
    .set({ closedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(boardPosts.id, postId), eq(boardPosts.coachId, viewer.userId), isNull(boardPosts.removedAt)))
    .returning({ id: boardPosts.id });
  if (!updated) return { ok: false, error: "That post is not available." };
  await noteReferralNeedEnded(postId);
  return { ok: true };
}

export async function reportBoardPost(
  viewer: Viewer,
  postId: string,
  reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canReadBoard(viewer) || !isPlayerId(postId)) return { ok: false, error: "That post is not available." };
  const text = reason.trim();
  if (text.length < 4 || text.length > 500) return { ok: false, error: "Write a short reason." };
  const note = boardNoteError(text);
  if (note) return { ok: false, error: note };
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const post = await loadBoardPost(viewer, postId);
  if (!post || post.mine) return { ok: false, error: "That post is not available." };
  await db.insert(boardReports).values({ postId, reporterId: viewer.userId, reason: text });
  return { ok: true };
}

export async function moderateBoardPost(
  postId: string,
  action: "hide" | "remove",
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isPlayerId(postId)) return { ok: false, error: "That post is not available." };
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = new Date();
  const [updated] = await db
    .update(boardPosts)
    .set(action === "hide" ? { hiddenAt: now, updatedAt: now } : { removedAt: now, updatedAt: now })
    .where(eq(boardPosts.id, postId))
    .returning({ id: boardPosts.id });
  if (!updated) return { ok: false, error: "That post is not available." };
  await db.update(boardReports).set({ status: "reviewed" }).where(eq(boardReports.postId, postId));
  await noteReferralNeedEnded(postId);
  return { ok: true };
}

export async function listOpenBoardReports(): Promise<
  { id: string; postId: string; teamName: string; reason: string; createdAt: Date }[]
> {
  const db = getDb();
  if (!db) return [];
  return db
    .select({
      id: boardReports.id,
      postId: boardReports.postId,
      teamName: boardPosts.teamName,
      reason: boardReports.reason,
      createdAt: boardReports.createdAt,
    })
    .from(boardReports)
    .innerJoin(boardPosts, eq(boardPosts.id, boardReports.postId))
    .where(eq(boardReports.status, "open"))
    .orderBy(desc(boardReports.createdAt));
}
