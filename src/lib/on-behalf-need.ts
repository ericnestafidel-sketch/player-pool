import { desc, eq, sql } from "drizzle-orm";
import { boardPosts, coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { saveBoardPost, toPublicNeed, type BoardInput } from "@/lib/board";
import { boardNeedState, boardNeedTitle, type NeedState } from "@/lib/board-rules";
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

export function onBehalfLimitErrors(input: { state: string; ageGroup: string }): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!(ON_BEHALF_STATES as readonly string[]).includes(input.state.trim().toUpperCase())) {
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
  input: { state: string; ageGroup: string; notes: string },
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
