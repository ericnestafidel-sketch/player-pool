import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { boardPosts, coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { boardNeedTitle, closeInstant, formatLongDate, indianaToday, shiftIsoDate } from "@/lib/board-rules";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  deliverNeedExpiryReminder,
  deliverNeedPosted,
  type CoachEmailOutcome,
} from "@/lib/alerts-mail";
import { isPlayerId } from "@/lib/player-access";
import type { Viewer } from "@/lib/viewer";

/** Email the coach this many days before an active Need closes. Sent once per close date. */
export const NEED_EXPIRY_REMINDER_DAYS = 3;
/** One-tap extend / repost moves the close date forward by this many days. */
export const NEED_EXTEND_DAYS = 14;

export function daysUntilClose(today: string, closesOn: string): number {
  const [fromYear, fromMonth, fromDay] = today.split("-").map(Number);
  const [toYear, toMonth, toDay] = closesOn.split("-").map(Number);
  const from = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const to = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((to - from) / 86400000);
}

/**
 * True when an active Need should get the closing-soon email today.
 * The window is 1–3 days before the close date. A reminder already sent for this
 * close date is skipped, so extending the date can allow one later reminder.
 */
export function needExpiryReminderDue(input: {
  closesOn: string;
  endsOn: string;
  closed: boolean;
  hidden: boolean;
  removed: boolean;
  remindedForClosesOn: string | null;
  today: string;
}): boolean {
  if (input.closed || input.hidden || input.removed) return false;
  if (input.remindedForClosesOn === input.closesOn) return false;
  if (input.closesOn < input.today || input.endsOn < input.today) return false;
  const days = daysUntilClose(input.today, input.closesOn);
  return days >= 1 && days <= NEED_EXPIRY_REMINDER_DAYS;
}

/** Next close and end dates after a 14-day extend, or a repost when the spot has already closed. */
export function planNeedExtension(input: {
  closesOn: string;
  endsOn: string;
  today: string;
  days?: number;
}): { closesOn: string; endsOn: string } {
  const days = input.days ?? NEED_EXTEND_DAYS;
  const base = input.closesOn >= input.today ? input.closesOn : input.today;
  const closesOn = shiftIsoDate(base, days);
  const endsOn = input.endsOn >= closesOn ? input.endsOn : closesOn;
  return { closesOn, endsOn };
}

/**
 * The emailed link carries the close date it would set. A later click with that same
 * date does not add another 14 days. A date past the 14-day cap is clamped.
 */
export function resolveExtendTarget(input: {
  closesOn: string;
  endsOn: string;
  today: string;
  requestedUntil?: string | null;
}): { closesOn: string; endsOn: string } {
  const planned = planNeedExtension(input);
  const requested = input.requestedUntil?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested)) return planned;
  if (requested > planned.closesOn || requested < input.today) return planned;
  const endsOn = input.endsOn >= requested ? input.endsOn : requested;
  return { closesOn: requested, endsOn };
}

/** True when the spot is already open through the target dates, so a second tap changes nothing. */
export function extendAlreadyApplied(input: {
  closesOn: string;
  endsOn: string;
  manuallyClosed: boolean;
  targetClosesOn: string;
  targetEndsOn: string;
  today: string;
}): boolean {
  if (input.manuallyClosed) return false;
  if (input.closesOn < input.today || input.endsOn < input.today) return false;
  return input.closesOn >= input.targetClosesOn && input.endsOn >= input.targetEndsOn;
}

export function extendPath(postId: string, until: string): string {
  return `/board/${postId}/extend/${until}`;
}

export async function deliverNeedPostedConfirmation(input: {
  coachId: string;
  postId: string;
  title: string;
  closesOn: string;
}): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, input.coachId)).limit(1);
    const link = absoluteUrl(`/board/${input.postId}`, siteOrigin());
    if (!user?.email || !link) return;
    await deliverNeedPosted({
      to: user.email,
      title: input.title,
      link,
      closesOnLabel: formatLongDate(input.closesOn),
    });
  } catch (error) {
    console.error("Could not send the Need posted email", error instanceof Error ? error.name : "");
  }
}

export type ExtendResult =
  | { ok: true; closesOn: string; changed: boolean }
  | { ok: false; error: string };

/** Owning approved coach only. Extends an open spot, or reposts a closed one, by 14 days. */
export async function extendBoardPost(
  viewer: Viewer,
  postId: string,
  requestedUntil?: string | null,
  now = new Date(),
): Promise<ExtendResult> {
  const canExtend = viewer.role === "coach" && viewer.coachStatus === "approved" && viewer.emailVerified;
  if (!canExtend || !isPlayerId(postId)) {
    return { ok: false, error: "Only the coach who posted this spot can extend it." };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [post] = await db
    .select({
      id: boardPosts.id,
      closesOn: boardPosts.closesOn,
      endsOn: boardPosts.endsOn,
      closedAt: boardPosts.closedAt,
      hiddenAt: boardPosts.hiddenAt,
      removedAt: boardPosts.removedAt,
    })
    .from(boardPosts)
    .where(and(eq(boardPosts.id, postId), eq(boardPosts.coachId, viewer.userId)))
    .limit(1);
  if (!post || post.hiddenAt || post.removedAt) {
    return { ok: false, error: "That spot is not available." };
  }
  const today = indianaToday(now);
  const target = resolveExtendTarget({
    closesOn: post.closesOn,
    endsOn: post.endsOn,
    today,
    requestedUntil,
  });
  if (
    extendAlreadyApplied({
      closesOn: post.closesOn,
      endsOn: post.endsOn,
      manuallyClosed: Boolean(post.closedAt),
      targetClosesOn: target.closesOn,
      targetEndsOn: target.endsOn,
      today,
    })
  ) {
    return { ok: true, closesOn: post.closesOn, changed: false };
  }
  const [updated] = await db
    .update(boardPosts)
    .set({
      closesOn: target.closesOn,
      endsOn: target.endsOn,
      neededThrough: target.endsOn,
      expiresAt: closeInstant(target.closesOn),
      closedAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(boardPosts.id, postId),
        eq(boardPosts.coachId, viewer.userId),
        isNull(boardPosts.removedAt),
        isNull(boardPosts.hiddenAt),
      ),
    )
    .returning({ closesOn: boardPosts.closesOn });
  if (!updated) return { ok: false, error: "That spot is not available." };
  return { ok: true, closesOn: updated.closesOn, changed: true };
}

export type ReminderRunCounts = { attempted: number; sent: number; failed: number; notConfigured: number };

/** Daily catch-up. Counts only, no names or emails. Never throws. */
export async function sendNeedExpiryReminders(now = new Date()): Promise<ReminderRunCounts> {
  const counts: ReminderRunCounts = { attempted: 0, sent: 0, failed: 0, notConfigured: 0 };
  try {
    const db = getDb();
    if (!db) return counts;
    const today = indianaToday(now);
    const soonest = shiftIsoDate(today, 1);
    const latest = shiftIsoDate(today, NEED_EXPIRY_REMINDER_DAYS);
    const due = await db
      .select({
        id: boardPosts.id,
        ageGroup: boardPosts.ageGroup,
        positions: boardPosts.positions,
        closesOn: boardPosts.closesOn,
        endsOn: boardPosts.endsOn,
        remindedFor: boardPosts.expiryRemindedClosesOn,
        email: users.email,
      })
      .from(boardPosts)
      .innerJoin(coaches, eq(coaches.userId, boardPosts.coachId))
      .innerJoin(users, eq(users.id, boardPosts.coachId))
      .where(
        and(
          isNull(boardPosts.closedAt),
          isNull(boardPosts.hiddenAt),
          isNull(boardPosts.removedAt),
          eq(coaches.status, "approved"),
          gte(boardPosts.closesOn, soonest),
          lte(boardPosts.closesOn, latest),
          gte(boardPosts.endsOn, today),
          sql`${boardPosts.expiryRemindedClosesOn} is distinct from ${boardPosts.closesOn}`,
        ),
      )
      .limit(50);
    counts.attempted = due.length;
    for (const row of due) {
      if (
        !needExpiryReminderDue({
          closesOn: row.closesOn,
          endsOn: row.endsOn,
          closed: false,
          hidden: false,
          removed: false,
          remindedForClosesOn: row.remindedFor,
          today,
        })
      ) {
        continue;
      }
      const [claimed] = await db
        .update(boardPosts)
        .set({ expiryRemindedClosesOn: row.closesOn })
        .where(
          and(
            eq(boardPosts.id, row.id),
            sql`${boardPosts.expiryRemindedClosesOn} is distinct from ${boardPosts.closesOn}`,
          ),
        )
        .returning({ id: boardPosts.id });
      if (!claimed) continue;
      const planned = planNeedExtension({ closesOn: row.closesOn, endsOn: row.endsOn, today });
      const extendLink = absoluteUrl(extendPath(row.id, planned.closesOn), siteOrigin());
      const needLink = absoluteUrl(`/board/${row.id}`, siteOrigin());
      let outcome: CoachEmailOutcome = "failed";
      if (row.email && extendLink && needLink) {
        outcome = await deliverNeedExpiryReminder({
          to: row.email,
          title: boardNeedTitle({ ageGroup: row.ageGroup, positions: row.positions }),
          closesOnLabel: formatLongDate(row.closesOn),
          extendLink,
          needLink,
        });
      } else if (!row.email) {
        outcome = "failed";
      }
      if (outcome === "sent") {
        counts.sent += 1;
        continue;
      }
      counts.failed += 1;
      if (outcome === "not_configured") counts.notConfigured += 1;
      try {
        await db
          .update(boardPosts)
          .set({ expiryRemindedClosesOn: row.remindedFor })
          .where(eq(boardPosts.id, row.id));
      } catch (error) {
        console.error("Could not release the Need reminder claim", error instanceof Error ? error.name : "");
      }
      if (outcome === "not_configured") break;
    }
  } catch (error) {
    console.error("Could not send Need expiry reminders", error instanceof Error ? error.name : "");
  }
  return counts;
}
