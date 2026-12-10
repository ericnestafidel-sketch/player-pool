import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import {
  boardReports,
  contactRequests,
  parents,
  players,
  profileViews,
  reports,
  subscriptions,
  threadReports,
  users,
} from "@/db/schema";
import { getDb, type Database } from "@/db";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { sendCoachEmailOutcome } from "@/lib/new-player-alert";
import { supportEmail } from "@/lib/legal";

/**
 * M6: carry out the 24-month retention promises in src/content/legal/privacy.md (Section 9):
 * - "Messages and the profile view log: Deleted along with the player profile, or 24 months
 *   after the conversation's last activity, whichever comes first."
 * - "Parent or Coach account (email, name): Until you ask us to close your account, or 24 months
 *   of inactivity."
 * - "Player profile: ... If your account has no active listing and you haven't signed in for
 *   24 months, we email you and then delete it."
 * Runs from the daily season-expire cron. Idempotent, logs counts only, never throws.
 */

export const RETENTION_MONTHS = 24;

export type RetentionCounts = {
  viewLogDeleted: number;
  conversationsDeleted: number;
  inactiveParentsFound: number;
  noticesSent: number;
  noticesWaiting: number;
  noticesCleared: number;
  inactiveParentsDeleted: number;
  inactiveParentsAnonymized: number;
  noticeEmailFailed: number;
  skippedClerkUnavailable: number;
};

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function emptyCounts(): RetentionCounts {
  return {
    viewLogDeleted: 0,
    conversationsDeleted: 0,
    inactiveParentsFound: 0,
    noticesSent: 0,
    noticesWaiting: 0,
    noticesCleared: 0,
    inactiveParentsDeleted: 0,
    inactiveParentsAnonymized: 0,
    noticeEmailFailed: 0,
    skippedClerkUnavailable: 0,
  };
}

export function retentionCutoff(now: Date, months = RETENTION_MONTHS): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}

export const NOTICE_GRACE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ParentRetentionAction =
  | "none"
  | "send_notice"
  | "wait"
  | "delete"
  | "clear_notice";

/**
 * Decide what the daily run does for one parent account.
 * - Active (signed in within 24 months, or has an active listing): clear any pending notice.
 * - Inactive, no notice yet: send the notice and record the time (only if the email goes out).
 * - Inactive, notice less than 30 days old: wait.
 * - Inactive, notice at least 30 days old: delete or anonymize.
 * A parent who becomes active and later inactive again starts over, because the notice was cleared.
 */
export function parentRetentionAction(input: {
  inactive: boolean;
  noticeSentAt: Date | null;
  now: Date;
}): ParentRetentionAction {
  if (!input.inactive) return input.noticeSentAt ? "clear_notice" : "none";
  if (!input.noticeSentAt) return "send_notice";
  const age = input.now.getTime() - input.noticeSentAt.getTime();
  return age >= NOTICE_GRACE_DAYS * DAY_MS ? "delete" : "wait";
}

const DELETED_EMAIL_DOMAIN = "deleted.invalid";

export function deletedAccountEmail(userId: string): string {
  return "deleted-" + userId + "@" + DELETED_EMAIL_DOMAIN;
}

/**
 * Remove one parent account's data from our database.
 * - Every player profile (including soft-deleted ones) is hard-deleted. Cascades remove stats,
 *   highlights, weekends, views, coach notes, contact requests and messages, and listing rows.
 * - The users row (email, phone) and parents row are deleted, unless a safety report points at
 *   the account (reports are kept 5 years). Then the account is anonymized instead: email,
 *   phone, and display name are replaced.
 */
export async function purgeParentAccountData(
  tx: Tx,
  userId: string,
): Promise<"deleted" | "anonymized"> {
  await tx.delete(players).where(eq(players.parentId, userId));
  const [report] = await tx
    .select({ id: reports.id })
    .from(reports)
    .where(eq(reports.reporterParentId, userId))
    .limit(1);
  const [threadReport] = await tx
    .select({ id: threadReports.id })
    .from(threadReports)
    .where(eq(threadReports.reporterId, userId))
    .limit(1);
  const [boardReport] = await tx
    .select({ id: boardReports.id })
    .from(boardReports)
    .where(eq(boardReports.reporterId, userId))
    .limit(1);
  // Listing rows always cascade from players; delete any stray row that has no player.
  await tx.delete(subscriptions).where(eq(subscriptions.parentId, userId));
  if (report || threadReport || boardReport) {
    await tx
      .update(users)
      .set({ email: deletedAccountEmail(userId), phone: null })
      .where(eq(users.id, userId));
    await tx
      .update(parents)
      .set({ displayName: "Deleted account", heardAbout: null, signupSource: null })
      .where(eq(parents.userId, userId));
    return "anonymized";
  }
  await tx.delete(parents).where(eq(parents.userId, userId));
  await tx.delete(users).where(and(eq(users.id, userId), eq(users.role, "parent")));
  return "deleted";
}

async function deleteClerkUser(userId: string): Promise<boolean> {
  if (!process.env.CLERK_SECRET_KEY) return false;
  try {
    const client = await clerkClient();
    await client.users.deleteUser(userId);
    return true;
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status === 404) return true;
    console.error("Retention: could not delete Clerk user", error instanceof Error ? error.name : "");
    return false;
  }
}

/** Messages and profile views whose last activity is more than 24 months ago. */
async function purgeOldMessagesAndViews(db: Database, cutoff: Date, counts: RetentionCounts) {
  const views = await db
    .delete(profileViews)
    .where(sql`${profileViews.viewedAt} < ${cutoff}`)
    .returning({ id: profileViews.id });
  counts.viewLogDeleted = views.length;

  // A conversation's last activity is the later of its opening note and its latest reply.
  // Conversations with a thread report are kept (safety reports: 5 years).
  const oldThreads = await db
    .select({ id: contactRequests.id })
    .from(contactRequests)
    .where(
      and(
        sql`greatest(${contactRequests.createdAt}, coalesce((select max(cm.created_at) from contact_messages cm where cm.request_id = ${contactRequests.id}), ${contactRequests.createdAt})) < ${cutoff}`,
        sql`not exists (select 1 from thread_reports tr where tr.request_id = ${contactRequests.id})`,
      ),
    );
  if (oldThreads.length > 0) {
    const deleted = await db
      .delete(contactRequests)
      .where(inArray(contactRequests.id, oldThreads.map((row) => row.id)))
      .returning({ id: contactRequests.id });
    counts.conversationsDeleted = deleted.length;
  }
}

type ClerkActivity = { lastActivity: number | null; found: boolean };

/** Last activity in Clerk: the later of last sign-in and last active. Null when Clerk has neither. */
async function clerkActivityFor(userIds: string[]): Promise<Map<string, ClerkActivity> | null> {
  if (!process.env.CLERK_SECRET_KEY) return null;
  const result = new Map<string, ClerkActivity>();
  try {
    const client = await clerkClient();
    for (let index = 0; index < userIds.length; index += 100) {
      const batch = userIds.slice(index, index + 100);
      const { data } = await client.users.getUserList({ userId: batch, limit: 100 });
      for (const user of data) {
        const stamps = [user.lastSignInAt, user.lastActiveAt].filter(
          (value): value is number => typeof value === "number",
        );
        result.set(user.id, {
          found: true,
          lastActivity: stamps.length > 0 ? Math.max(...stamps) : null,
        });
      }
    }
    return result;
  } catch (error) {
    console.error("Retention: could not read Clerk activity", error instanceof Error ? error.name : "");
    return null;
  }
}

export function inactivityNoticeCopy(input: { parentLink: string; support: string }): {
  subject: string;
  text: string;
} {
  return {
    subject: "Your Player Pool account will be deleted in 30 days unless you sign in",
    text: [
      "Hello,",
      "",
      "Your Player Pool parent account has had no sign-in for 24 months and has no active listing. As our Privacy Policy says, your account and its player profiles will be deleted in 30 days unless you sign in.",
      "",
      "To keep your account, just sign in within 30 days:",
      input.parentLink,
      "",
      "Questions? Contact us at " + input.support + ".",
      "",
      "The Player Pool team",
    ].join("\n"),
  };
}

/**
 * Daily retention pass. Safe to run twice: deleted rows stay deleted.
 */
export async function runRetentionCleanup(now = new Date()): Promise<RetentionCounts> {
  const counts = emptyCounts();
  const db = getDb();
  if (!db) return counts;
  const cutoff = retentionCutoff(now);

  try {
    await purgeOldMessagesAndViews(db, cutoff, counts);
  } catch (error) {
    console.error("Retention: message and view cleanup failed", error instanceof Error ? error.name : "");
  }

  try {
    // Parent accounts only. Coach accounts are not touched by this job.
    const parentRows = await db
      .select({
        userId: parents.userId,
        email: users.email,
        createdAt: users.createdAt,
        noticeSentAt: parents.retentionNoticeSentAt,
      })
      .from(parents)
      .innerJoin(users, eq(users.id, parents.userId))
      .where(eq(users.role, "parent"));
    const candidates = parentRows.filter((row) => !row.email.endsWith("@" + DELETED_EMAIL_DOMAIN));
    if (candidates.length === 0) return counts;

    // Parents with an active listing (a paid or free listing that has not expired, on a
    // profile that is not deleted) are kept.
    const activeRows = await db
      .select({ parentId: players.parentId })
      .from(players)
      .innerJoin(subscriptions, eq(subscriptions.playerId, players.id))
      .where(
        and(
          isNull(players.deletedAt),
          isNotNull(subscriptions.paidAt),
          sql`${subscriptions.expiresAt} > ${now}`,
        ),
      );
    const active = new Set(activeRows.map((row) => row.parentId));

    const activity = await clerkActivityFor(candidates.map((row) => row.userId));
    if (!activity) {
      counts.skippedClerkUnavailable = candidates.length;
      return counts;
    }

    for (const row of candidates) {
      const clerk = activity.get(row.userId);
      // Not in Clerk: the login is already gone. Use our account creation date only if it is
      // itself older than 24 months, so a fresh row is never removed on missing data.
      const lastActivity = clerk?.found
        ? (clerk.lastActivity ?? row.createdAt.getTime())
        : row.createdAt.getTime();
      // Inactive = no sign-in or activity for 24 months AND no active listing.
      const inactive = lastActivity < cutoff.getTime() && !active.has(row.userId);
      if (inactive) counts.inactiveParentsFound += 1;
      const action = parentRetentionAction({ inactive, noticeSentAt: row.noticeSentAt, now });

      if (action === "clear_notice") {
        await db
          .update(parents)
          .set({ retentionNoticeSentAt: null })
          .where(eq(parents.userId, row.userId));
        counts.noticesCleared += 1;
        continue;
      }
      if (action === "wait" || action === "none") {
        if (action === "wait") counts.noticesWaiting += 1;
        continue;
      }
      if (action === "send_notice") {
        // Record the send time only after the email goes out. A failed email records nothing.
        const sent = await sendCoachEmailOutcome(
          row.email,
          inactivityNoticeCopy({
            parentLink: absoluteUrl("/parent", siteOrigin()) ?? "https://player-pool.net/parent",
            support: supportEmail(),
          }),
        );
        if (sent !== "sent") {
          counts.noticeEmailFailed += 1;
          continue;
        }
        await db
          .update(parents)
          .set({ retentionNoticeSentAt: now })
          .where(and(eq(parents.userId, row.userId), isNull(parents.retentionNoticeSentAt)));
        counts.noticesSent += 1;
        continue;
      }
      // action === "delete": notice is at least 30 days old and the parent is still inactive.
      const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(48304)`);
        return purgeParentAccountData(tx, row.userId);
      });
      if (clerk?.found) await deleteClerkUser(row.userId);
      if (outcome === "deleted") counts.inactiveParentsDeleted += 1;
      else counts.inactiveParentsAnonymized += 1;
    }
  } catch (error) {
    console.error("Retention: inactive account cleanup failed", error instanceof Error ? error.name : "");
  }
  return counts;
}

/** Parent self-serve "Delete my account". Removes the data, then the Clerk login. */
export async function deleteParentAccount(
  userId: string,
): Promise<{ ok: true; clerkDeleted: boolean } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Could not delete your account right now. Please try again later." };
  const [row] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row || row.role !== "parent") {
    return { ok: false, error: "Only a parent account can be deleted here." };
  }
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(48304)`);
      await purgeParentAccountData(tx, userId);
    });
  } catch (error) {
    console.error("Account deletion failed", error instanceof Error ? error.name : "");
    return { ok: false, error: "Could not delete your account right now. Please try again, or contact us." };
  }
  const clerkDeleted = await deleteClerkUser(userId);
  return { ok: true, clerkDeleted };
}
