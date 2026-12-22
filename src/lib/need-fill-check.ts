import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  boardPosts,
  coaches,
  contactRequests,
  needApplications,
  needFillChecks,
  players,
  users,
} from "@/db/schema";
import { getDb } from "@/db";
import { actionExpiry, signActionToken, verifyActionToken, type ActionPurpose } from "@/lib/action-token";
import { needStillOpen } from "@/lib/board-rules";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  needFillCheckCopy,
  needFilledConfirmCopy,
  sendNotificationsEmail,
  type MarketplaceEmailOutcome,
} from "@/lib/marketplace-mail";
import { isPlayerId } from "@/lib/player-access";
import { noteReferralNeedEnded } from "@/lib/referral";

export const FILL_CHECK_AFTER_MS = 48 * 60 * 60 * 1000;
export const FILL_CHECK_REMINDER_AFTER_MS = 5 * 24 * 60 * 60 * 1000;
export const FILL_CHECK_CAP_MS = 7 * 24 * 60 * 60 * 1000;
export const FILL_CHECK_TOKEN_DAYS = 14;
export const FILL_CHECK_UNDO_DAYS = 7;

export type FillCheckAnswer = "pending" | "filled" | "filled_one" | "still_looking" | "no_reply";

export type FillCheckAskInput = {
  needOpen: boolean;
  coachApproved: boolean;
  coachHasEmail: boolean;
  realContactOnly: boolean;
  firstContactAt: Date | null;
  lastAskSentAt: Date | null;
  pendingUnanswered: boolean;
  lastAnswer: FillCheckAnswer | null;
  lastAnsweredAt: Date | null;
  now: Date;
};

/** First filled-check email: 48h after the first real contact, coach claimed, Need still open. */
export function fillCheckAskDue(input: FillCheckAskInput): boolean {
  if (!input.needOpen || !input.coachApproved || !input.coachHasEmail) return false;
  if (!input.realContactOnly || !input.firstContactAt) return false;
  if (input.now.getTime() - input.firstContactAt.getTime() < FILL_CHECK_AFTER_MS) return false;
  if (input.pendingUnanswered) return false;
  if (input.lastAskSentAt && input.now.getTime() - input.lastAskSentAt.getTime() < FILL_CHECK_CAP_MS) {
    return false;
  }
  if (input.lastAnswer === "filled") return false;
  if (
    input.lastAnswer === "still_looking" &&
    input.lastAnsweredAt &&
    input.firstContactAt.getTime() <= input.lastAnsweredAt.getTime()
  ) {
    return false;
  }
  return true;
}

export function fillCheckReminderDue(input: {
  askSentAt: Date | null;
  reminderSentAt: Date | null;
  answer: FillCheckAnswer | null;
  needOpen: boolean;
  now: Date;
}): boolean {
  if (!input.needOpen || !input.askSentAt || input.reminderSentAt) return false;
  if (input.answer && input.answer !== "pending") return false;
  return input.now.getTime() - input.askSentAt.getTime() >= FILL_CHECK_REMINDER_AFTER_MS;
}

/** Silence never archives a Need. After the one reminder, we only record no-reply. */
export function fillCheckSilenceArchives(): boolean {
  return false;
}

export function fillCheckPath(token: string): string {
  return `/need-check/${encodeURIComponent(token)}`;
}

export type FillCheckRunCounts = {
  asked: number;
  reminded: number;
  skipped: number;
  failed: number;
  notConfigured: number;
};

type NeedContact = {
  needId: string;
  coachId: string;
  ageGroup: string;
  county: string;
  playersNeeded: number;
  firstContactAt: Date;
  realContact: boolean;
};

async function firstRealContacts(now: Date): Promise<NeedContact[]> {
  const db = getDb();
  if (!db) return [];
  const openNeeds = await db
    .select({
      id: boardPosts.id,
      coachId: boardPosts.coachId,
      ageGroup: boardPosts.ageGroup,
      county: boardPosts.county,
      playersNeeded: boardPosts.playersNeeded,
      createdAt: boardPosts.createdAt,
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
        isNull(boardPosts.closedAt),
        isNull(boardPosts.hiddenAt),
        isNull(boardPosts.removedAt),
        eq(coaches.status, "approved"),
      ),
    );
  const contacts: NeedContact[] = [];
  for (const need of openNeeds) {
    if (!needStillOpen(need.closesOn, need.endsOn, now)) continue;
    const [application] = await db
      .select({
        createdAt: needApplications.createdAt,
        adminTest: players.adminTest,
      })
      .from(needApplications)
      .innerJoin(players, eq(players.parentId, needApplications.parentId))
      .where(and(eq(needApplications.postId, need.id), eq(players.adminTest, false), isNull(players.deletedAt)))
      .orderBy(needApplications.createdAt)
      .limit(1);
    const [thread] = await db
      .select({
        createdAt: contactRequests.createdAt,
        adminTest: players.adminTest,
      })
      .from(contactRequests)
      .innerJoin(players, eq(players.id, contactRequests.playerId))
      .where(
        and(
          eq(contactRequests.coachId, need.coachId),
          eq(players.adminTest, false),
          isNull(players.deletedAt),
          sql`${contactRequests.createdAt} >= ${need.createdAt}`,
          eq(players.ageGroup, need.ageGroup),
        ),
      )
      .orderBy(contactRequests.createdAt)
      .limit(1);
    const times = [application?.createdAt, thread?.createdAt].filter((value): value is Date => Boolean(value));
    if (times.length === 0) continue;
    const firstContactAt = times.reduce((earliest, value) => (value < earliest ? value : earliest));
    contacts.push({
      needId: need.id,
      coachId: need.coachId,
      ageGroup: need.ageGroup,
      county: need.county,
      playersNeeded: need.playersNeeded,
      firstContactAt,
      realContact: true,
    });
  }
  return contacts;
}

async function latestCheck(needId: string) {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(needFillChecks)
    .where(eq(needFillChecks.needId, needId))
    .orderBy(desc(needFillChecks.createdAt))
    .limit(1);
  return row ?? null;
}

function tokenFor(
  purpose: ActionPurpose,
  needId: string,
  coachId: string,
  checkId: string,
  now: Date,
  days: number,
): string | null {
  return signActionToken({
    purpose,
    subjectId: needId,
    actorId: coachId,
    recordId: checkId,
    exp: actionExpiry(now, days),
  });
}

async function coachEmail(coachId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, coachId)).limit(1);
  return row?.email ?? null;
}

/** Daily catch-up. Counts only. Never archives on silence. Never throws. */
export async function runNeedFillChecks(now = new Date()): Promise<FillCheckRunCounts> {
  const counts: FillCheckRunCounts = { asked: 0, reminded: 0, skipped: 0, failed: 0, notConfigured: 0 };
  try {
    const db = getDb();
    if (!db) return counts;
    const contacts = await firstRealContacts(now);
    for (const contact of contacts) {
      const latest = await latestCheck(contact.needId);
      const email = await coachEmail(contact.coachId);
      const pendingUnanswered = Boolean(latest && latest.answer === "pending" && latest.askSentAt);
      if (
        fillCheckReminderDue({
          askSentAt: latest?.askSentAt ?? null,
          reminderSentAt: latest?.reminderSentAt ?? null,
          answer: (latest?.answer as FillCheckAnswer | undefined) ?? null,
          needOpen: true,
          now,
        })
      ) {
        if (!latest || !email) {
          counts.skipped += 1;
          continue;
        }
        const filled = tokenFor("need-filled", contact.needId, contact.coachId, latest.id, now, FILL_CHECK_TOKEN_DAYS);
        const open = tokenFor("need-open", contact.needId, contact.coachId, latest.id, now, FILL_CHECK_TOKEN_DAYS);
        const filledLink = filled ? absoluteUrl(fillCheckPath(filled), siteOrigin()) : null;
        const openLink = open ? absoluteUrl(fillCheckPath(open), siteOrigin()) : null;
        if (!filledLink || !openLink) {
          counts.failed += 1;
          continue;
        }
        const [claimed] = await db
          .update(needFillChecks)
          .set({ reminderSentAt: now })
          .where(and(eq(needFillChecks.id, latest.id), isNull(needFillChecks.reminderSentAt), eq(needFillChecks.answer, "pending")))
          .returning({ id: needFillChecks.id });
        if (!claimed) continue;
        const outcome = await sendNotificationsEmail(
          email,
          needFillCheckCopy({
            ageGroup: contact.ageGroup,
            county: contact.county,
            filledLink,
            openLink,
            reminder: true,
          }),
        );
        if (outcome === "sent") counts.reminded += 1;
        else {
          counts.failed += 1;
          if (outcome === "not_configured") counts.notConfigured += 1;
          await db.update(needFillChecks).set({ reminderSentAt: null }).where(eq(needFillChecks.id, latest.id));
        }
        continue;
      }
      if (
        latest?.askSentAt &&
        latest.reminderSentAt &&
        latest.answer === "pending" &&
        now.getTime() - latest.reminderSentAt.getTime() >= 24 * 60 * 60 * 1000
      ) {
        await db
          .update(needFillChecks)
          .set({ answer: "no_reply" })
          .where(and(eq(needFillChecks.id, latest.id), eq(needFillChecks.answer, "pending")));
        counts.skipped += 1;
        continue;
      }
      const due = fillCheckAskDue({
        needOpen: true,
        coachApproved: true,
        coachHasEmail: Boolean(email),
        realContactOnly: contact.realContact,
        firstContactAt: contact.firstContactAt,
        lastAskSentAt: latest?.askSentAt ?? null,
        pendingUnanswered,
        lastAnswer: (latest?.answer as FillCheckAnswer | undefined) ?? null,
        lastAnsweredAt: latest?.answeredAt ?? null,
        now,
      });
      if (!due || !email) {
        counts.skipped += 1;
        continue;
      }
      const [created] = await db
        .insert(needFillChecks)
        .values({
          needId: contact.needId,
          coachId: contact.coachId,
          firstContactAt: contact.firstContactAt,
          spotsBefore: contact.playersNeeded,
          answer: "pending",
        })
        .returning({ id: needFillChecks.id });
      if (!created) {
        counts.failed += 1;
        continue;
      }
      const filled = tokenFor("need-filled", contact.needId, contact.coachId, created.id, now, FILL_CHECK_TOKEN_DAYS);
      const open = tokenFor("need-open", contact.needId, contact.coachId, created.id, now, FILL_CHECK_TOKEN_DAYS);
      const filledLink = filled ? absoluteUrl(fillCheckPath(filled), siteOrigin()) : null;
      const openLink = open ? absoluteUrl(fillCheckPath(open), siteOrigin()) : null;
      if (!filledLink || !openLink) {
        counts.failed += 1;
        await db.delete(needFillChecks).where(eq(needFillChecks.id, created.id));
        continue;
      }
      const [claimed] = await db
        .update(needFillChecks)
        .set({ askSentAt: now })
        .where(and(eq(needFillChecks.id, created.id), isNull(needFillChecks.askSentAt)))
        .returning({ id: needFillChecks.id });
      if (!claimed) continue;
      const outcome: MarketplaceEmailOutcome = await sendNotificationsEmail(
        email,
        needFillCheckCopy({
          ageGroup: contact.ageGroup,
          county: contact.county,
          filledLink,
          openLink,
        }),
      );
      if (outcome === "sent") counts.asked += 1;
      else {
        counts.failed += 1;
        if (outcome === "not_configured") counts.notConfigured += 1;
        await db.update(needFillChecks).set({ askSentAt: null }).where(eq(needFillChecks.id, created.id));
      }
    }
  } catch (error) {
    console.error("Need fill checks failed", error instanceof Error ? error.name : "");
  }
  return counts;
}

export type FillCheckView = {
  token: string;
  purpose: ActionPurpose;
  ageGroup: string;
  county: string;
  state: string;
  playersNeeded: number;
  closed: boolean;
  expired: boolean;
  invalid: boolean;
  answered: boolean;
  canUndo: boolean;
};

export async function loadFillCheckView(token: string, now = new Date()): Promise<FillCheckView> {
  const empty: FillCheckView = {
    token,
    purpose: "need-filled",
    ageGroup: "",
    county: "",
    state: "",
    playersNeeded: 1,
    closed: false,
    expired: false,
    invalid: true,
    answered: false,
    canUndo: false,
  };
  const verified = verifyActionToken(token, { now });
  if (!verified.ok) {
    return { ...empty, expired: verified.reason === "expired", invalid: verified.reason !== "expired" };
  }
  const db = getDb();
  if (!db) return empty;
  const [need] = await db
    .select({
      id: boardPosts.id,
      coachId: boardPosts.coachId,
      ageGroup: boardPosts.ageGroup,
      county: boardPosts.county,
      state: boardPosts.state,
      playersNeeded: boardPosts.playersNeeded,
      closedAt: boardPosts.closedAt,
    })
    .from(boardPosts)
    .where(eq(boardPosts.id, verified.payload.subjectId))
    .limit(1);
  const [check] = await db
    .select()
    .from(needFillChecks)
    .where(eq(needFillChecks.id, verified.payload.recordId))
    .limit(1);
  if (!need || !check || need.coachId !== verified.payload.actorId || check.needId !== need.id) {
    return empty;
  }
  return {
    token,
    purpose: verified.payload.purpose,
    ageGroup: need.ageGroup,
    county: need.county,
    state: need.state,
    playersNeeded: need.playersNeeded,
    closed: Boolean(need.closedAt),
    expired: false,
    invalid: false,
    answered: check.answer !== "pending" && check.answer !== "no_reply",
    canUndo: Boolean(check.undoUntil && check.undoUntil.getTime() > now.getTime() && need.closedAt),
  };
}

export type FillCheckApplyResult =
  | { ok: true; outcome: "filled" | "still_looking" | "decremented" | "reactivated" | "choose_spots" }
  | { ok: false; error: string };

/** Apply a confirmed button press. GET must never call this. */
export async function applyFillCheckAction(
  token: string,
  postedPurpose: string,
  now = new Date(),
): Promise<FillCheckApplyResult> {
  const verified = verifyActionToken(token, { now });
  if (!verified.ok) return { ok: false, error: "That link is not valid." };
  if (postedPurpose !== verified.payload.purpose) return { ok: false, error: "That link is not valid." };
  if (!isPlayerId(verified.payload.subjectId) || !isPlayerId(verified.payload.recordId)) {
    return { ok: false, error: "That link is not valid." };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [need] = await db
    .select()
    .from(boardPosts)
    .where(eq(boardPosts.id, verified.payload.subjectId))
    .limit(1);
  const [check] = await db
    .select()
    .from(needFillChecks)
    .where(eq(needFillChecks.id, verified.payload.recordId))
    .limit(1);
  if (!need || !check || need.coachId !== verified.payload.actorId || check.coachId !== need.coachId) {
    return { ok: false, error: "That link is not valid." };
  }

  if (verified.payload.purpose === "need-open") {
    if (check.answer !== "pending" && check.answer !== "no_reply") {
      return { ok: true, outcome: "still_looking" };
    }
    await db
      .update(needFillChecks)
      .set({ answer: "still_looking", answeredAt: now })
      .where(eq(needFillChecks.id, check.id));
    return { ok: true, outcome: "still_looking" };
  }

  if (verified.payload.purpose === "need-undo") {
    if (!check.undoUntil || check.undoUntil.getTime() <= now.getTime()) {
      return { ok: false, error: "That undo link has expired." };
    }
    await db
      .update(boardPosts)
      .set({
        closedAt: null,
        playersNeeded: check.spotsBefore ?? need.playersNeeded,
        updatedAt: now,
      })
      .where(eq(boardPosts.id, need.id));
    await db
      .update(needFillChecks)
      .set({ answer: "still_looking", answeredAt: now, undoUntil: null, filledAt: null })
      .where(eq(needFillChecks.id, check.id));
    return { ok: true, outcome: "reactivated" };
  }

  if (verified.payload.purpose === "need-filled") {
    if (need.playersNeeded > 1) return { ok: true, outcome: "choose_spots" };
    return archiveNeed(need.id, check.id, check.spotsBefore ?? need.playersNeeded, now);
  }

  if (verified.payload.purpose === "need-one-spot") {
    if (need.playersNeeded <= 1) {
      return archiveNeed(need.id, check.id, check.spotsBefore ?? need.playersNeeded, now);
    }
    await db
      .update(boardPosts)
      .set({ playersNeeded: need.playersNeeded - 1, updatedAt: now })
      .where(eq(boardPosts.id, need.id));
    await db
      .update(needFillChecks)
      .set({
        answer: "filled_one",
        answeredAt: now,
        filledAt: now,
        undoUntil: new Date(now.getTime() + FILL_CHECK_UNDO_DAYS * 24 * 60 * 60 * 1000),
      })
      .where(eq(needFillChecks.id, check.id));
    return { ok: true, outcome: "decremented" };
  }

  if (verified.payload.purpose === "need-all-spots") {
    return archiveNeed(need.id, check.id, check.spotsBefore ?? need.playersNeeded, now);
  }

  return { ok: false, error: "That link is not valid." };
}

async function archiveNeed(
  needId: string,
  checkId: string,
  spotsBefore: number,
  now: Date,
): Promise<FillCheckApplyResult> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [need] = await db
    .select({
      id: boardPosts.id,
      coachId: boardPosts.coachId,
      ageGroup: boardPosts.ageGroup,
      closedAt: boardPosts.closedAt,
      createdAt: boardPosts.createdAt,
    })
    .from(boardPosts)
    .where(eq(boardPosts.id, needId))
    .limit(1);
  if (!need) return { ok: false, error: "That Need is not available." };
  if (!need.closedAt) {
    await db
      .update(boardPosts)
      .set({ closedAt: now, updatedAt: now })
      .where(and(eq(boardPosts.id, needId), isNull(boardPosts.closedAt)));
    await noteReferralNeedEnded(needId, now);
  }
  const undoUntil = new Date(now.getTime() + FILL_CHECK_UNDO_DAYS * 24 * 60 * 60 * 1000);
  await db
    .update(needFillChecks)
    .set({
      answer: "filled",
      answeredAt: now,
      filledAt: now,
      undoUntil,
      spotsBefore,
      timeToFillMs: Math.max(0, now.getTime() - need.createdAt.getTime()),
    })
    .where(eq(needFillChecks.id, checkId));
  const email = await coachEmail(need.coachId);
  const undo = tokenFor("need-undo", needId, need.coachId, checkId, now, FILL_CHECK_UNDO_DAYS);
  const undoLink = undo ? absoluteUrl(fillCheckPath(undo), siteOrigin()) : null;
  if (email && undoLink) {
    await sendNotificationsEmail(email, needFilledConfirmCopy({ ageGroup: need.ageGroup, undoLink }));
  }
  return { ok: true, outcome: "filled" };
}

export function fillCheckConfirmLinks(input: {
  needId: string;
  coachId: string;
  checkId: string;
  now?: Date;
}): { filled: string | null; open: string | null; oneSpot: string | null; allSpots: string | null; undo: string | null } {
  const now = input.now ?? new Date();
  const make = (purpose: ActionPurpose, days: number) => {
    const token = tokenFor(purpose, input.needId, input.coachId, input.checkId, now, days);
    return token ? fillCheckPath(token) : null;
  };
  return {
    filled: make("need-filled", FILL_CHECK_TOKEN_DAYS),
    open: make("need-open", FILL_CHECK_TOKEN_DAYS),
    oneSpot: make("need-one-spot", FILL_CHECK_TOKEN_DAYS),
    allSpots: make("need-all-spots", FILL_CHECK_TOKEN_DAYS),
    undo: make("need-undo", FILL_CHECK_UNDO_DAYS),
  };
}
