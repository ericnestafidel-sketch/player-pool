import { and, desc, eq, isNull } from "drizzle-orm";
import { coaches, contactMessages, contactRequests, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { actionExpiry, signActionToken, verifyActionToken } from "@/lib/action-token";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import {
  contactDeclinedCopy,
  contactNudgeCopy,
  contactRepliedCopy,
  contactSentCopy,
  sendNotificationsEmail,
} from "@/lib/marketplace-mail";
import { isPlayerId } from "@/lib/player-access";

export const REPLY_NUDGE_AFTER_MS = 24 * 60 * 60 * 1000;
export const CONTACT_DECLINE_TOKEN_DAYS = 14;

export type ReplyContact = {
  id: string;
  createdAt: Date;
  openedBy: "parent" | "coach";
  firstReplyAt: Date | null;
  nudgeSentAt: Date | null;
  declinedAt: Date | null;
  status: string;
  adminTest: boolean;
  paused: boolean;
  deletedAt: Date | null;
  needClosed: boolean;
  coachStatus?: string | null;
};

export function recipientRole(openedBy: "parent" | "coach"): "parent" | "coach" {
  return openedBy === "coach" ? "parent" : "coach";
}

export function isRecipientReply(openedBy: "parent" | "coach", authorRole: string): boolean {
  return authorRole === recipientRole(openedBy);
}

/** One nudge after 24h with no recipient reply. Never a second nudge. */
export function replyNudgeDue(contact: ReplyContact, now: Date): boolean {
  if (contact.adminTest || contact.paused || contact.deletedAt) return false;
  if (contact.status !== "sent" || contact.declinedAt || contact.firstReplyAt || contact.nudgeSentAt) {
    return false;
  }
  if (contact.needClosed) return false;
  if (contact.coachStatus && contact.coachStatus !== "approved") return false;
  return now.getTime() - contact.createdAt.getTime() >= REPLY_NUDGE_AFTER_MS;
}

export function stuckContact(contact: ReplyContact, now: Date): boolean {
  if (contact.adminTest || contact.deletedAt) return false;
  if (contact.status !== "sent" || contact.declinedAt || contact.firstReplyAt) return false;
  return now.getTime() - contact.createdAt.getTime() >= REPLY_NUDGE_AFTER_MS;
}

export type ReplySpeedMetrics = {
  total: number;
  replied: number;
  replyRate: number;
  repliedWithin24h: number;
  repliedWithin24hRate: number;
  medianMs: number | null;
  averageMs: number | null;
};

export function medianMs(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (left === undefined || right === undefined) return null;
  return (left + right) / 2;
}

/** Reply-speed metrics. TEST / adminTest rows must already be excluded by the caller. */
export function replySpeedMetrics(
  rows: { createdAt: Date; firstReplyAt: Date | null; adminTest?: boolean }[],
): ReplySpeedMetrics {
  const real = rows.filter((row) => !row.adminTest);
  const total = real.length;
  const delays = real
    .filter((row) => row.firstReplyAt)
    .map((row) => Math.max(0, (row.firstReplyAt as Date).getTime() - row.createdAt.getTime()));
  const replied = delays.length;
  const repliedWithin24h = delays.filter((ms) => ms <= REPLY_NUDGE_AFTER_MS).length;
  const averageMs = replied === 0 ? null : delays.reduce((sum, ms) => sum + ms, 0) / replied;
  return {
    total,
    replied,
    replyRate: total === 0 ? 0 : replied / total,
    repliedWithin24h,
    repliedWithin24hRate: total === 0 ? 0 : repliedWithin24h / total,
    medianMs: medianMs(delays),
    averageMs,
  };
}

export function inboxPath(role: "parent" | "coach", requestId: string): string {
  return role === "parent" ? `/parent/inbox/${requestId}` : `/coach/messages/${requestId}`;
}

export function declinePath(token: string): string {
  return `/contact-nudge/${encodeURIComponent(token)}`;
}

async function emailFor(userId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.email ?? null;
}

async function parentIdForRequest(requestId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ parentId: players.parentId })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .where(eq(contactRequests.id, requestId))
    .limit(1);
  return row?.parentId ?? null;
}

/** Record the first recipient reply. Later replies do not move the timestamp. */
export async function markContactReplied(
  requestId: string,
  authorRole: "parent" | "coach",
  now = new Date(),
): Promise<void> {
  const db = getDb();
  if (!db || !isPlayerId(requestId)) return;
  try {
    const [request] = await db
      .select({
        id: contactRequests.id,
        openedBy: contactRequests.openedBy,
        firstReplyAt: contactRequests.firstReplyAt,
        coachId: contactRequests.coachId,
        playerId: contactRequests.playerId,
      })
      .from(contactRequests)
      .where(eq(contactRequests.id, requestId))
      .limit(1);
    if (!request) return;
    const openedBy = request.openedBy === "parent" ? "parent" : "coach";
    if (!isRecipientReply(openedBy, authorRole)) return;
    if (!request.firstReplyAt) {
      await db
        .update(contactRequests)
        .set({ firstReplyAt: now })
        .where(and(eq(contactRequests.id, requestId), isNull(contactRequests.firstReplyAt)));
    }
    const senderId = openedBy === "coach" ? request.coachId : await parentIdForRequest(requestId);
    const senderRole = openedBy;
    if (!senderId) return;
    const email = await emailFor(senderId);
    const link = absoluteUrl(inboxPath(senderRole, requestId), siteOrigin());
    if (email && link) await sendNotificationsEmail(email, contactRepliedCopy({ inboxLink: link }));
  } catch (error) {
    console.error("Could not record a contact reply", error instanceof Error ? error.name : "");
  }
}

/** Sender confirmation after a new contact. Never throws. */
export async function confirmContactSent(input: {
  requestId: string;
  senderId: string;
  senderRole: "parent" | "coach";
}): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    const [claimed] = await db
      .update(contactRequests)
      .set({ senderConfirmedAt: new Date() })
      .where(and(eq(contactRequests.id, input.requestId), isNull(contactRequests.senderConfirmedAt)))
      .returning({ id: contactRequests.id });
    if (!claimed) return;
    const email = await emailFor(input.senderId);
    const link = absoluteUrl(inboxPath(input.senderRole, input.requestId), siteOrigin());
    if (email && link) await sendNotificationsEmail(email, contactSentCopy({ inboxLink: link }));
  } catch (error) {
    console.error("Could not send the contact confirmation", error instanceof Error ? error.name : "");
  }
}

export type NudgeRunCounts = { sent: number; skipped: number; failed: number; notConfigured: number };

async function backfillFirstReplies(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const pending = await db
    .select({
      id: contactRequests.id,
      openedBy: contactRequests.openedBy,
    })
    .from(contactRequests)
    .where(isNull(contactRequests.firstReplyAt));
  for (const request of pending) {
    const openedBy = request.openedBy === "parent" ? "parent" : "coach";
    const [reply] = await db
      .select({ createdAt: contactMessages.createdAt })
      .from(contactMessages)
      .where(and(eq(contactMessages.requestId, request.id), eq(contactMessages.authorRole, recipientRole(openedBy))))
      .orderBy(contactMessages.createdAt)
      .limit(1);
    if (!reply) continue;
    await db
      .update(contactRequests)
      .set({ firstReplyAt: reply.createdAt })
      .where(and(eq(contactRequests.id, request.id), isNull(contactRequests.firstReplyAt)));
  }
}

async function loadNudgeCandidates(): Promise<
  (ReplyContact & { coachId: string; parentId: string; ageGroup: string; county: string })[]
> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: contactRequests.id,
      createdAt: contactRequests.createdAt,
      openedBy: contactRequests.openedBy,
      firstReplyAt: contactRequests.firstReplyAt,
      nudgeSentAt: contactRequests.nudgeSentAt,
      declinedAt: contactRequests.declinedAt,
      status: contactRequests.status,
      adminTest: players.adminTest,
      paused: players.paused,
      deletedAt: players.deletedAt,
      coachId: contactRequests.coachId,
      parentId: players.parentId,
      ageGroup: players.ageGroup,
      county: players.county,
      coachStatus: coaches.status,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .innerJoin(coaches, eq(coaches.userId, contactRequests.coachId));
  return rows.map((row) => ({
    ...row,
    openedBy: row.openedBy === "parent" ? "parent" : "coach",
    needClosed: false,
  }));
}

/** Daily 24h reply nudge. At most one email per contact. Never throws. */
export async function runReplyNudges(now = new Date()): Promise<NudgeRunCounts> {
  const counts: NudgeRunCounts = { sent: 0, skipped: 0, failed: 0, notConfigured: 0 };
  try {
    const db = getDb();
    if (!db) return counts;
    await backfillFirstReplies();
    const candidates = await loadNudgeCandidates();
    for (const contact of candidates) {
      if (!replyNudgeDue(contact, now)) {
        counts.skipped += 1;
        continue;
      }
      const recipientRoleName = recipientRole(contact.openedBy);
      const recipientId = recipientRoleName === "parent" ? contact.parentId : contact.coachId;
      const email = await emailFor(recipientId);
      const inboxLink = absoluteUrl(inboxPath(recipientRoleName, contact.id), siteOrigin());
      const token = signActionToken({
        purpose: "contact-decline",
        subjectId: contact.id,
        actorId: recipientId,
        recordId: contact.id,
        exp: actionExpiry(now, CONTACT_DECLINE_TOKEN_DAYS),
      });
      const declineLink = token ? absoluteUrl(declinePath(token), siteOrigin()) : null;
      if (!email || !inboxLink || !declineLink) {
        counts.failed += 1;
        continue;
      }
      const [claimed] = await db
        .update(contactRequests)
        .set({ nudgeSentAt: now })
        .where(
          and(
            eq(contactRequests.id, contact.id),
            isNull(contactRequests.nudgeSentAt),
            isNull(contactRequests.firstReplyAt),
            isNull(contactRequests.declinedAt),
          ),
        )
        .returning({ id: contactRequests.id });
      if (!claimed) continue;
      const outcome = await sendNotificationsEmail(email, contactNudgeCopy({ inboxLink, declineLink }));
      if (outcome === "sent") counts.sent += 1;
      else {
        counts.failed += 1;
        if (outcome === "not_configured") counts.notConfigured += 1;
        await db.update(contactRequests).set({ nudgeSentAt: null }).where(eq(contactRequests.id, contact.id));
      }
    }
  } catch (error) {
    console.error("Reply nudges failed", error instanceof Error ? error.name : "");
  }
  return counts;
}

export async function loadDeclineView(token: string, now = new Date()) {
  const verified = verifyActionToken(token, { purpose: "contact-decline", now });
  if (!verified.ok) {
    return { invalid: verified.reason !== "expired", expired: verified.reason === "expired", done: false };
  }
  const db = getDb();
  if (!db) return { invalid: true, expired: false, done: false };
  const [row] = await db
    .select({
      id: contactRequests.id,
      declinedAt: contactRequests.declinedAt,
      firstReplyAt: contactRequests.firstReplyAt,
    })
    .from(contactRequests)
    .where(eq(contactRequests.id, verified.payload.subjectId))
    .limit(1);
  if (!row) return { invalid: true, expired: false, done: false };
  return { invalid: false, expired: false, done: Boolean(row.declinedAt), replied: Boolean(row.firstReplyAt) };
}

/** Confirm Not a fit. GET must never call this. */
export async function applyContactDecline(token: string, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const verified = verifyActionToken(token, { purpose: "contact-decline", now });
  if (!verified.ok) return { ok: false, error: "That link is not valid." };
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [request] = await db
    .select({
      id: contactRequests.id,
      openedBy: contactRequests.openedBy,
      coachId: contactRequests.coachId,
      declinedAt: contactRequests.declinedAt,
      firstReplyAt: contactRequests.firstReplyAt,
      parentId: players.parentId,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .where(eq(contactRequests.id, verified.payload.subjectId))
    .limit(1);
  if (!request) return { ok: false, error: "That link is not valid." };
  const openedBy = request.openedBy === "parent" ? "parent" : "coach";
  const recipientId = openedBy === "coach" ? request.parentId : request.coachId;
  if (recipientId !== verified.payload.actorId) return { ok: false, error: "That link is not valid." };
  if (request.firstReplyAt) return { ok: false, error: "This conversation already has a reply." };
  if (!request.declinedAt) {
    await db
      .update(contactRequests)
      .set({ declinedAt: now, status: "closed" })
      .where(eq(contactRequests.id, request.id));
    const senderId = openedBy === "coach" ? request.coachId : request.parentId;
    const email = await emailFor(senderId);
    const link = absoluteUrl(inboxPath(openedBy, request.id), siteOrigin());
    if (email && link) await sendNotificationsEmail(email, contactDeclinedCopy({ inboxLink: link }));
  }
  return { ok: true };
}

export type StuckContactRow = {
  id: string;
  ageHours: number;
  openedBy: "parent" | "coach";
  recipientRole: "parent" | "coach";
  ageGroup: string;
  county: string;
  state: string;
  nudgeSent: boolean;
  playerLabel: string;
};

export async function listStuckContacts(now = new Date()): Promise<StuckContactRow[]> {
  const db = getDb();
  if (!db) return [];
  await backfillFirstReplies();
  const rows = await db
    .select({
      id: contactRequests.id,
      createdAt: contactRequests.createdAt,
      openedBy: contactRequests.openedBy,
      firstReplyAt: contactRequests.firstReplyAt,
      nudgeSentAt: contactRequests.nudgeSentAt,
      declinedAt: contactRequests.declinedAt,
      status: contactRequests.status,
      adminTest: players.adminTest,
      paused: players.paused,
      deletedAt: players.deletedAt,
      ageGroup: players.ageGroup,
      county: players.county,
      state: players.state,
      publicNumber: players.publicNumber,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .orderBy(desc(contactRequests.createdAt));
  return rows
    .filter((row) =>
      stuckContact(
        {
          id: row.id,
          createdAt: row.createdAt,
          openedBy: row.openedBy === "parent" ? "parent" : "coach",
          firstReplyAt: row.firstReplyAt,
          nudgeSentAt: row.nudgeSentAt,
          declinedAt: row.declinedAt,
          status: row.status,
          adminTest: row.adminTest,
          paused: row.paused,
          deletedAt: row.deletedAt,
          needClosed: false,
        },
        now,
      ),
    )
    .map((row) => ({
      id: row.id,
      ageHours: Math.floor((now.getTime() - row.createdAt.getTime()) / (60 * 60 * 1000)),
      openedBy: row.openedBy === "parent" ? "parent" : "coach",
      recipientRole: recipientRole(row.openedBy === "parent" ? "parent" : "coach"),
      ageGroup: row.ageGroup,
      county: row.county,
      state: row.state,
      nudgeSent: Boolean(row.nudgeSentAt),
      playerLabel: `Player #${row.publicNumber}`,
    }));
}

export async function loadReplySpeedMetrics(): Promise<ReplySpeedMetrics> {
  const db = getDb();
  if (!db) {
    return replySpeedMetrics([]);
  }
  await backfillFirstReplies();
  const rows = await db
    .select({
      createdAt: contactRequests.createdAt,
      firstReplyAt: contactRequests.firstReplyAt,
      adminTest: players.adminTest,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId));
  return replySpeedMetrics(rows);
}

export const RECENT_CONTACTS_LIMIT = 50;

export const RECENT_CONTACT_FIELDS = [
  "sentAt",
  "ageGroup",
  "location",
  "status",
  "replyTime",
  "nudgeSent",
] as const;

export type RecentContactInput = {
  createdAt: Date;
  firstReplyAt: Date | null;
  nudgeSentAt: Date | null;
  adminTest: boolean;
  ageGroup: string;
  county: string;
  state: string;
};

export type RecentContactRow = {
  sentAt: Date;
  ageGroup: string;
  location: string;
  status: "Replied" | "Waiting";
  replyTime: string;
  nudgeSent: "Yes" | "No";
};

/** County and state only. Never a town or street address. */
export function formatCountyState(county: string, state: string): string {
  const name = county.trim().replace(/\s+(county|co\.?)$/i, "");
  return `${name} County, ${state.trim()}`;
}

/** Compact first-reply delay: `29 min`, `3h 12m`, or `—` while waiting. */
export function formatFirstReplyTime(createdAt: Date, firstReplyAt: Date | null): string {
  if (!firstReplyAt) return "—";
  const totalMinutes = Math.max(0, Math.round((firstReplyAt.getTime() - createdAt.getTime()) / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/**
 * Newest real contacts for the admin table.
 * TEST / adminTest rows are dropped with the same rule as reply-speed metrics.
 */
export function recentContactRows(
  rows: RecentContactInput[],
  limit = RECENT_CONTACTS_LIMIT,
): RecentContactRow[] {
  return [...rows]
    .filter((row) => !row.adminTest)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, Math.max(0, limit))
    .map((row) => ({
      sentAt: row.createdAt,
      ageGroup: row.ageGroup,
      location: formatCountyState(row.county, row.state),
      status: row.firstReplyAt ? "Replied" : "Waiting",
      replyTime: formatFirstReplyTime(row.createdAt, row.firstReplyAt),
      nudgeSent: row.nudgeSentAt ? "Yes" : "No",
    }));
}

export async function loadRecentContacts(): Promise<RecentContactRow[]> {
  const db = getDb();
  if (!db) return [];
  await backfillFirstReplies();
  const rows = await db
    .select({
      createdAt: contactRequests.createdAt,
      firstReplyAt: contactRequests.firstReplyAt,
      nudgeSentAt: contactRequests.nudgeSentAt,
      adminTest: players.adminTest,
      ageGroup: players.ageGroup,
      county: players.county,
      state: players.state,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .where(eq(players.adminTest, false))
    .orderBy(desc(contactRequests.createdAt))
    .limit(RECENT_CONTACTS_LIMIT);
  return recentContactRows(rows);
}

export async function unansweredNudgeBanner(
  userId: string,
  role: "parent" | "coach",
  now = new Date(),
): Promise<{ requestId: string; href: string } | null> {
  const db = getDb();
  if (!db) return null;
  const rows = await db
    .select({
      id: contactRequests.id,
      createdAt: contactRequests.createdAt,
      openedBy: contactRequests.openedBy,
      firstReplyAt: contactRequests.firstReplyAt,
      nudgeSentAt: contactRequests.nudgeSentAt,
      declinedAt: contactRequests.declinedAt,
      status: contactRequests.status,
      adminTest: players.adminTest,
      paused: players.paused,
      deletedAt: players.deletedAt,
      coachId: contactRequests.coachId,
      parentId: players.parentId,
    })
    .from(contactRequests)
    .innerJoin(players, eq(players.id, contactRequests.playerId))
    .where(role === "coach" ? eq(contactRequests.coachId, userId) : eq(players.parentId, userId));
  const due = rows.find((row) => {
    const openedBy = row.openedBy === "parent" ? "parent" : "coach";
    if (recipientRole(openedBy) !== role) return false;
    return stuckContact(
      {
        id: row.id,
        createdAt: row.createdAt,
        openedBy,
        firstReplyAt: row.firstReplyAt,
        nudgeSentAt: row.nudgeSentAt,
        declinedAt: row.declinedAt,
        status: row.status,
        adminTest: row.adminTest,
        paused: row.paused,
        deletedAt: row.deletedAt,
        needClosed: false,
      },
      now,
    );
  });
  if (!due) return null;
  return { requestId: due.id, href: inboxPath(role, due.id) };
}
