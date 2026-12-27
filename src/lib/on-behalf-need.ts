import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { boardPosts, coaches, contactRequests, needApplications, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { saveBoardPost, toPublicNeed, type BoardInput } from "@/lib/board";
import { needVisibleOnBoard, notifyParentsOfOpenNeed, parentNeedAlertOnTransition } from "@/lib/parent-need-alert";
import {
  boardFieldError,
  boardNeedState,
  boardNeedTitle,
  boardSchedule,
  closeInstant,
  neededByError,
  normalizeNeedSkillLevels,
  type NeedState,
} from "@/lib/board-rules";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS, boardAgeOptions } from "@/lib/coach-options";
import { canonicalCounty } from "@/lib/counties";
import { isLaunchState, launchStateMessage } from "@/lib/launch";
import { boardOnBehalfNoteError } from "@/lib/player-rules";
import { isPlayerId } from "@/lib/player-access";
import type { Viewer } from "@/lib/viewer";

/**
 * Done-for-you Coach Needs: an admin posts a Need on an approved coach's behalf, after the coach
 * OK'd the wording. Only for IN / IL / OH and 8U-17U. The Need is stored under the coach's account
 * and shows as the coach's Need; board_posts.posted_by_admin_at records the admin posting.
 */

export const ON_BEHALF_STATES = ["IN", "IL", "OH"] as const;
export const ON_BEHALF_AGES = ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U"] as const;

export type CoachRef = { coachEmail?: string; coachId?: string };

export type CoachLookup = {
  exists: boolean;
  approved: boolean;
  status: "pending" | "approved" | "denied" | "suspended" | null;
  coachId: string | null;
  teamName: string | null;
};

export async function lookupCoach(ref: CoachRef): Promise<CoachLookup | { error: string }> {
  const email = ref.coachEmail?.trim().toLowerCase() ?? "";
  const id = ref.coachId?.trim() ?? "";
  if (!email && !id) return { error: "Give the coach's account email (coachEmail) or id (coachId)." };
  const db = getDb();
  if (!db) return { error: "Database is not configured yet." };
  const match = id ? eq(users.id, id) : sql`lower(${users.email}) = ${email}`;
  const [row] = await db
    .select({ coachId: coaches.userId, status: coaches.status, teamName: coaches.teamName })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(match)
    .limit(1);
  if (!row) return { exists: false, approved: false, status: null, coachId: null, teamName: null };
  return {
    exists: true,
    approved: row.status === "approved",
    status: row.status,
    coachId: row.coachId,
    teamName: row.teamName,
  };
}

export type OnBehalfInput = Omit<BoardInput, "teamName"> & { teamName?: string };

export type OnBehalfResult =
  | { ok: true; id: string; title: string; url: string }
  | { ok: false; status: number; error?: string; fieldErrors: Record<string, string> };

export function onBehalfLimitErrors(input: { state: string; ageGroup: string; pickupEvent?: string }): Record<string, string> {
  const errors: Record<string, string> = {};
  const pickup = input.pickupEvent?.trim() === "cooperstown-july14";
  if (!pickup && !(ON_BEHALF_STATES as readonly string[]).includes(input.state.trim().toUpperCase())) {
    errors.state = "Needs posted on a coach's behalf are for Indiana, Illinois, or Ohio only.";
  }
  if (!(ON_BEHALF_AGES as readonly string[]).includes(input.ageGroup.trim())) {
    errors.ageGroup = "Needs posted on a coach's behalf are for 8U through 17U only.";
  }
  return errors;
}

export function siteOrigin(): string {
  return (process.env["APP_URL"]?.trim() || "https://player-pool.net").replace(/\/+$/, "");
}

export function needUrl(id: string): string {
  return `${siteOrigin()}/board/${id}`;
}

type Rejection = Extract<OnBehalfResult, { ok: false }>;

/** Pure checks before saving: state/age limits, note filter, and the coach must exist and be approved. */
export function onBehalfRejection(
  coach: CoachLookup | { error: string },
  input: { state: string; ageGroup: string; notes: string; pickupEvent?: string },
): Rejection | null {
  const limits = onBehalfLimitErrors(input);
  const noteProblem = boardOnBehalfNoteError(input.notes ?? "");
  if (noteProblem) limits.notes = noteProblem;
  if ("error" in coach) return { ok: false, status: 400, error: coach.error, fieldErrors: limits };
  if (!coach.exists) {
    return { ok: false, status: 404, error: "No coach account matches that email or id.", fieldErrors: limits };
  }
  if (!coach.approved) {
    return {
      ok: false,
      status: 409,
      error: `That coach is not approved (status: ${coach.status}). Nothing was posted.`,
      fieldErrors: limits,
    };
  }
  if (Object.keys(limits).length) return { ok: false, status: 400, fieldErrors: limits };
  return null;
}

export async function postNeedOnBehalf(
  ref: CoachRef,
  input: OnBehalfInput,
  now = new Date(),
): Promise<OnBehalfResult> {
  const coach = await lookupCoach(ref);
  const rejection = onBehalfRejection(coach, input);
  if (rejection || "error" in coach) return rejection ?? { ok: false, status: 400, fieldErrors: {} };
  const coachViewer: Viewer = {
    userId: coach.coachId as string,
    role: "coach",
    coachStatus: "approved",
    signupIntent: "coach",
    emailVerified: true,
  };
  const boardInput: BoardInput = {
    ...input,
    teamName: input.teamName?.trim() || coach.teamName || "",
  };
  const saved = await saveBoardPost(coachViewer, boardInput, undefined, now, { postedByAdmin: true });
  if (!saved.ok) return { ok: false, status: 400, error: saved.error, fieldErrors: saved.fieldErrors };
  return {
    ok: true,
    id: saved.id,
    title: boardNeedTitle({ ageGroup: boardInput.ageGroup, positions: boardInput.positions }),
    url: needUrl(saved.id),
  };
}

export type AdminNeedView = {
  id: string;
  title: string;
  url: string;
  coachId: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: number;
  eventName: string | null;
  notes: string | null;
  neededBy: string | null;
  fillIn: boolean;
  needState: NeedState;
  /** True when the Need is on the board right now (open, not hidden or removed, coach approved). */
  live: boolean;
  postedByAdmin: boolean;
  postedByAdminAt: string | null;
  createdAt: string;
};

const needColumns = {
  id: boardPosts.id,
  coachId: boardPosts.coachId,
  ageGroup: boardPosts.ageGroup,
  positions: boardPosts.positions,
  skillLevels: boardPosts.skillLevels,
  county: boardPosts.county,
  state: boardPosts.state,
  startsOn: boardPosts.startsOn,
  endsOn: boardPosts.endsOn,
  closesOn: boardPosts.closesOn,
  playersNeeded: boardPosts.playersNeeded,
  eventName: boardPosts.eventName,
  notes: boardPosts.notes,
  neededBy: boardPosts.neededBy,
  fillIn: boardPosts.fillIn,
  pickupEvent: boardPosts.pickupEvent,
  spotsFilled: boardPosts.spotsFilled,
  closedAt: boardPosts.closedAt,
  hiddenAt: boardPosts.hiddenAt,
  removedAt: boardPosts.removedAt,
  postedByAdminAt: boardPosts.postedByAdminAt,
  createdAt: boardPosts.createdAt,
  coachStatus: coaches.status,
};

type NeedRow = {
  id: string;
  coachId: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: number;
  eventName: string | null;
  notes: string | null;
  neededBy: string | null;
  fillIn: boolean;
  pickupEvent: string | null;
  spotsFilled: number;
  closedAt: Date | null;
  hiddenAt: Date | null;
  removedAt: Date | null;
  postedByAdminAt: Date | null;
  createdAt: Date;
  coachStatus: string;
};

function toAdminNeed(row: NeedRow, now: Date): AdminNeedView {
  const needState = boardNeedState(row, now);
  return {
    id: row.id,
    title: boardNeedTitle(row),
    url: needUrl(row.id),
    coachId: row.coachId,
    ageGroup: row.ageGroup,
    positions: row.positions,
    skillLevels: row.skillLevels,
    county: row.county,
    state: row.state,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    closesOn: row.closesOn,
    playersNeeded: row.playersNeeded,
    eventName: row.eventName,
    notes: row.notes,
    neededBy: row.neededBy,
    fillIn: Boolean(row.fillIn),
    needState,
    live: needState === "open" && !row.hiddenAt && !row.removedAt && row.coachStatus === "approved",
    postedByAdmin: row.postedByAdminAt !== null,
    postedByAdminAt: row.postedByAdminAt ? row.postedByAdminAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function loadNeedForAdmin(id: string, now = new Date()): Promise<AdminNeedView | null> {
  if (!isPlayerId(id)) return null;
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select(needColumns)
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(eq(boardPosts.id, id))
    .limit(1);
  return row ? toAdminNeed(row, now) : null;
}

export type NeedNoteAudit = {
  total: number;
  /** Open on the board right now. */
  live: number;
  /** Needs whose note fails today's note check (town, school, name, and so on). Hidden on the public board. */
  noteHidden: { id: string; live: boolean }[];
  /** Needs whose stored county is not a real county in its state. Shown as the state only on the public board. */
  countyNotReal: { id: string; live: boolean }[];
};

/** Counts only. No note text, county text, or coach details are returned. */
export async function auditNeedNotes(now = new Date()): Promise<NeedNoteAudit> {
  const db = getDb();
  const empty: NeedNoteAudit = { total: 0, live: 0, noteHidden: [], countyNotReal: [] };
  if (!db) return empty;
  const rows = await db
    .select(needColumns)
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(sql`${boardPosts.removedAt} is null`);
  const out: NeedNoteAudit = { total: rows.length, live: 0, noteHidden: [], countyNotReal: [] };
  for (const row of rows) {
    const live = toAdminNeed(row, now).live;
    if (live) out.live += 1;
    const publicView = toPublicNeed(row);
    if (row.notes?.trim() && publicView.note === null) out.noteHidden.push({ id: row.id, live });
    if (publicView.county === null) out.countyNotReal.push({ id: row.id, live });
  }
  return out;
}

export type RelayThread = { id: string; coachId: string; playerId: string };

/**
 * Contact threads that should follow a Need to a new coach: threads on the previous coach
 * for a player whose parent already applied. A later apply uses the Need's coach id, so new
 * relay messages go to that coach too.
 */
export function relayThreadIds(input: {
  fromCoachId: string;
  toCoachId: string;
  applicantParentIds: readonly string[];
  players: readonly { id: string; parentId: string }[];
  threads: readonly RelayThread[];
}): string[] {
  if (!input.fromCoachId || input.fromCoachId === input.toCoachId) return [];
  const parents = new Set(input.applicantParentIds);
  const playerIds = new Set(
    input.players.filter((player) => parents.has(player.parentId)).map((player) => player.id),
  );
  const ids: string[] = [];
  for (const thread of input.threads) {
    if (thread.coachId === input.fromCoachId && playerIds.has(thread.playerId)) ids.push(thread.id);
  }
  return ids;
}

/** 404 when the coach does not exist, 409 when the coach is not approved, 404 when the Need is missing. */
export function reassignTargetError(
  need: { id: string } | null,
  coach: CoachLookup | { error: string },
): { status: number; error: string } | null {
  if ("error" in coach) return { status: 400, error: coach.error };
  if (!coach.exists || !coach.coachId) {
    return { status: 404, error: "No coach account matches that email or id." };
  }
  if (!coach.approved) {
    return {
      status: 409,
      error: `That coach is not approved (status: ${coach.status}). Nothing was moved.`,
    };
  }
  if (!need) return { status: 404, error: "No Need with that id." };
  return null;
}

export type ReassignResult =
  | { ok: true; id: string; coachId: string; relayed: number }
  | { ok: false; status: number; error: string };

/**
 * Moves a Need onto an approved coach, including one an admin posted under a different coach.
 * Existing relay threads for parents who applied move with it. New applies read the Need's coach.
 */
export async function reassignNeed(needId: string, ref: CoachRef): Promise<ReassignResult> {
  if (!isPlayerId(needId)) return { ok: false, status: 404, error: "No Need with that id." };
  const coach = await lookupCoach(ref);
  const early = reassignTargetError({ id: needId }, coach);
  if (early && ("error" in coach || !coach.exists || !coach.approved)) return { ok: false, ...early };
  if ("error" in coach || !coach.coachId) {
    return { ok: false, status: 400, error: "Could not move that Need." };
  }
  const db = getDb();
  if (!db) return { ok: false, status: 400, error: "Database is not configured yet." };
  const [need] = await db
    .select({
      id: boardPosts.id,
      coachId: boardPosts.coachId,
      closedAt: boardPosts.closedAt,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
      closesOn: boardPosts.closesOn,
      endsOn: boardPosts.endsOn,
      coachStatus: coaches.status,
    })
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(eq(boardPosts.id, needId))
    .limit(1);
  const problem = reassignTargetError(need ?? null, coach);
  if (problem) return { ok: false, ...problem };
  const toCoachId = coach.coachId;
  const fromCoachId = need?.coachId ?? "";
  const wasLive = need
    ? needVisibleOnBoard(
        {
          coachStatus: need.coachStatus,
          closedAt: need.closedAt,
          hiddenAt: need.hiddenAt,
          removedAt: need.removedAt,
          closesOn: need.closesOn,
          endsOn: need.endsOn,
        },
        new Date(),
      )
    : false;
  const teamName = coach.teamName?.trim() ?? "";
  const applications =
    fromCoachId === toCoachId
      ? []
      : await db
          .select({ parentId: needApplications.parentId })
          .from(needApplications)
          .where(eq(needApplications.postId, needId));
  const parentIds = [...new Set(applications.map((row) => row.parentId))];
  let playerRows: { id: string; parentId: string }[] = [];
  let threadRows: RelayThread[] = [];
  if (parentIds.length > 0) {
    playerRows = await db
      .select({ id: players.id, parentId: players.parentId })
      .from(players)
      .where(inArray(players.parentId, parentIds));
    const playerIds = playerRows.map((row) => row.id);
    if (playerIds.length > 0) {
      threadRows = await db
        .select({
          id: contactRequests.id,
          coachId: contactRequests.coachId,
          playerId: contactRequests.playerId,
        })
        .from(contactRequests)
        .where(and(eq(contactRequests.coachId, fromCoachId), inArray(contactRequests.playerId, playerIds)));
    }
  }
  const relayIds = relayThreadIds({
    fromCoachId,
    toCoachId,
    applicantParentIds: parentIds,
    players: playerRows,
    threads: threadRows,
  });
  await db.transaction(async (tx) => {
    await tx
      .update(boardPosts)
      .set({
        coachId: toCoachId,
        ...(teamName ? { teamName } : {}),
        updatedAt: new Date(),
      })
      .where(eq(boardPosts.id, needId));
    if (relayIds.length > 0) {
      await tx.update(contactRequests).set({ coachId: toCoachId }).where(inArray(contactRequests.id, relayIds));
    }
  });
  const nowLive =
    need !== undefined &&
    needVisibleOnBoard(
      {
        coachStatus: "approved",
        closedAt: need.closedAt,
        hiddenAt: need.hiddenAt,
        removedAt: need.removedAt,
        closesOn: need.closesOn,
        endsOn: need.endsOn,
      },
      new Date(),
    );
  if (parentNeedAlertOnTransition(wasLive, nowLive)) {
    try {
      await notifyParentsOfOpenNeed(needId);
    } catch (error) {
      console.error("Could not notify parents about a reassigned Need", error instanceof Error ? error.name : "");
    }
  }
  return { ok: true, id: needId, coachId: toCoachId, relayed: relayIds.length };
}

/** Fields an admin may change on an existing Need. Omitted keys stay as stored. */
export type NeedPatch = {
  startsOn?: string;
  endsOn?: string;
  closesOn?: string;
  playersNeeded?: string;
  notes?: string;
  ageGroup?: string;
  positions?: string[];
  skillLevels?: string[];
  county?: string;
  state?: string;
  neededBy?: string | null;
  fillIn?: boolean;
  spotsFilled?: string;
};

/** The stored post the coach edit form would load, including fields this PATCH cannot change. */
export type NeedEditSource = {
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  state: string;
  county: string;
  teamName: string;
  eventName: string | null;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: number;
  notes: string | null;
  neededBy: string | null;
  fillIn: boolean;
  pickupEvent: string | null;
};

/** Columns written for a valid patch. Derived columns travel with the field that owns them. */
export type NeedEditWrite = {
  ageGroup?: string;
  positions?: string[];
  skillLevels?: string[];
  county?: string;
  state?: string;
  startsOn?: string;
  endsOn?: string;
  neededThrough?: string;
  closesOn?: string;
  expiresAt?: Date;
  playersNeeded?: number;
  notes?: string | null;
  neededBy?: string | null;
  fillIn?: boolean;
  spotsFilled?: number;
};

const NEED_PATCH_KEYS = [
  "startsOn",
  "endsOn",
  "closesOn",
  "playersNeeded",
  "notes",
  "ageGroup",
  "positions",
  "skillLevels",
  "county",
  "state",
  "neededBy",
  "fillIn",
  "spotsFilled",
] as const satisfies readonly (keyof NeedPatch)[];

export function needPatchIsEmpty(patch: NeedPatch): boolean {
  return NEED_PATCH_KEYS.every((key) => patch[key] === undefined);
}

/**
 * Same checks as a coach saving an edit (`saveBoardPost`): age, positions, levels, launch state,
 * county, the public note filter, and `boardSchedule` for the dates. Team name and event name are
 * not in this patch, so a stored value is left as it is and is not re-checked.
 * A blank `closesOn` means the day before the start. Leaving `closesOn` out of the patch keeps
 * the stored close date.
 */
export function planNeedEdit(
  source: NeedEditSource,
  patch: NeedPatch,
): { ok: true; set: NeedEditWrite } | { ok: false; fieldErrors: Record<string, string> } {
  const input: BoardInput = {
    // Placeholders so the coach checkers do not reject a field this edit cannot change.
    teamName: "Team",
    eventName: "",
    ageGroup: patch.ageGroup ?? source.ageGroup,
    positions: patch.positions ?? source.positions,
    skillLevels: patch.skillLevels ?? source.skillLevels,
    state: patch.state ?? source.state,
    county: patch.county ?? source.county,
    startsOn: patch.startsOn ?? source.startsOn,
    endsOn: patch.endsOn ?? source.endsOn,
    closesOn: patch.closesOn ?? source.closesOn,
    playersNeeded: patch.playersNeeded ?? String(source.playersNeeded),
    notes: patch.notes ?? source.notes ?? "",
    neededBy: patch.neededBy === undefined ? (source.neededBy ?? "") : (patch.neededBy ?? ""),
    fillIn: patch.fillIn ?? source.fillIn,
    pickupEvent: source.pickupEvent ?? "",
  };
  const errors = boardFieldError({
    ...input,
    ageLabels: boardAgeOptions(source.ageGroup),
    levelLabels: [...BASEBALL_LEVELS],
    positionLabels: [...BASEBALL_POSITIONS],
    allowAnyUsState: source.pickupEvent === "cooperstown-july14",
  });
  if (source.pickupEvent !== "cooperstown-july14" && !isLaunchState(input.state)) errors.state = launchStateMessage();
  const schedule = boardSchedule(input);
  Object.assign(errors, schedule.errors);
  const neededByProblem = neededByError(input.neededBy);
  if (neededByProblem) errors.neededBy = neededByProblem;
  if (Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  const set: NeedEditWrite = {};
  if (patch.ageGroup !== undefined) set.ageGroup = input.ageGroup;
  if (patch.positions !== undefined) set.positions = input.positions;
  if (patch.skillLevels !== undefined) set.skillLevels = normalizeNeedSkillLevels(input.skillLevels);
  if (patch.county !== undefined) set.county = canonicalCounty(input.state, input.county) ?? input.county.trim();
  if (patch.state !== undefined) set.state = input.state.trim().toUpperCase();
  if (patch.startsOn !== undefined) set.startsOn = input.startsOn.trim();
  if (patch.endsOn !== undefined) {
    set.endsOn = input.endsOn.trim();
    set.neededThrough = input.endsOn.trim();
  }
  if (patch.closesOn !== undefined) {
    set.closesOn = schedule.closesOn;
    set.expiresAt = closeInstant(schedule.closesOn);
  }
  if (patch.playersNeeded !== undefined) set.playersNeeded = schedule.playersNeeded;
  if (patch.notes !== undefined) set.notes = input.notes.trim() || null;
  if (patch.neededBy !== undefined) set.neededBy = input.neededBy.trim() || null;
  if (patch.fillIn !== undefined) set.fillIn = Boolean(input.fillIn);
  if (patch.spotsFilled !== undefined) {
    const filled = Math.trunc(Number(patch.spotsFilled));
    if (!Number.isInteger(filled) || filled < 0 || filled > 99) {
      return { ok: false, fieldErrors: { spotsFilled: "Enter filled spots as a whole number from 0 to 99." } };
    }
    set.spotsFilled = filled;
  }
  return { ok: true, set };
}

export type UpdateNeedResult =
  | { ok: true; need: AdminNeedView }
  | { ok: false; status: number; error?: string; fieldErrors: Record<string, string> };

/**
 * Updates only the fields in the patch. Does not email parents: an edit is not a new Need, and the
 * need_alerts sent-log stays in place so a later send still skips parents who already got this one.
 * Posting on behalf records the admin on posted_by_admin_at and, only for a referred coach's first
 * Need, a referral audit row. There is no edit audit, so this leaves both of those alone.
 */
export async function updateNeedForAdmin(id: string, patch: NeedPatch, now = new Date()): Promise<UpdateNeedResult> {
  if (!isPlayerId(id)) return { ok: false, status: 404, error: "No Need with that id.", fieldErrors: {} };
  if (needPatchIsEmpty(patch)) {
    return { ok: false, status: 400, error: "Send at least one field to update.", fieldErrors: {} };
  }
  const db = getDb();
  if (!db) return { ok: false, status: 400, error: "Database is not configured yet.", fieldErrors: {} };
  const [row] = await db
    .select({
      ageGroup: boardPosts.ageGroup,
      positions: boardPosts.positions,
      skillLevels: boardPosts.skillLevels,
      state: boardPosts.state,
      county: boardPosts.county,
      teamName: boardPosts.teamName,
      eventName: boardPosts.eventName,
      startsOn: boardPosts.startsOn,
      endsOn: boardPosts.endsOn,
      closesOn: boardPosts.closesOn,
      playersNeeded: boardPosts.playersNeeded,
      notes: boardPosts.notes,
      neededBy: boardPosts.neededBy,
      fillIn: boardPosts.fillIn,
      pickupEvent: boardPosts.pickupEvent,
      removedAt: boardPosts.removedAt,
    })
    .from(boardPosts)
    .where(eq(boardPosts.id, id))
    .limit(1);
  if (!row || row.removedAt) return { ok: false, status: 404, error: "No Need with that id.", fieldErrors: {} };
  const plan = planNeedEdit(row, patch);
  if (!plan.ok) return { ok: false, status: 400, fieldErrors: plan.fieldErrors };
  const [updated] = await db
    .update(boardPosts)
    .set({ ...plan.set, updatedAt: now })
    .where(and(eq(boardPosts.id, id), isNull(boardPosts.removedAt)))
    .returning({ id: boardPosts.id });
  if (!updated) return { ok: false, status: 404, error: "No Need with that id.", fieldErrors: {} };
  const need = await loadNeedForAdmin(id, now);
  if (!need) return { ok: false, status: 404, error: "No Need with that id.", fieldErrors: {} };
  return { ok: true, need };
}

export async function listNeedsForCoach(coachId: string, now = new Date()): Promise<AdminNeedView[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select(needColumns)
    .from(boardPosts)
    .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
    .where(eq(boardPosts.coachId, coachId))
    .orderBy(desc(boardPosts.createdAt))
    .limit(50);
  return rows.map((row) => toAdminNeed(row, now));
}
