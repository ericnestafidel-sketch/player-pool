import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import {
  announcementCampaigns,
  announcementSends,
  coaches,
  parents,
  players,
  subscriptions,
  users,
} from "@/db/schema";
import { getDb } from "@/db";
import { actionExpiry, signActionToken, verifyActionToken } from "@/lib/action-token";
import { emailIsSuppressed, normalizeEmailAddress } from "@/lib/email-suppression";
import { isTestProfileName } from "@/lib/funnel";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { sendNotificationsEmail, type MarketplaceEmailOutcome } from "@/lib/marketplace-mail";
import { paidListingEnforced } from "@/lib/player-access";

/** CAN-SPAM postal address already published on the Privacy Policy and Terms. */
export const ANNOUNCEMENT_POSTAL_ADDRESS = "52 E Main St Ste 3 #2172, Danville, IN 46122";

export const NEWS_UNSUBSCRIBE_SUBJECT = "00000000-0000-4000-8000-000000000009";
export const NEWS_TOKEN_DAYS = 400;

/** Stay under Resend's default 2 requests/second. */
export const ANNOUNCEMENT_SEND_GAP_MS = 550;
/** Leave a buffer inside the 60s function limit so a re-call can resume. */
export const ANNOUNCEMENT_TIME_BUDGET_MS = 48_000;
/** A claim left in "sending" longer than the function limit can be retried. */
export const ANNOUNCEMENT_CLAIM_STALE_MS = 90_000;

const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const PII_RE =
  /player\s*#|@[a-z0-9.-]+\.[a-z]{2,}|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\btown\b|\bphone\b|\bemail address\b/i;
const SITE_URL_RE = /https?:\/\/(?:www\.)?player-pool\.net(?:\/[^\s]*)?|\b(?:www\.)?player-pool\.net(?:\/[^\s]*)?/gi;

export type AnnouncementAudience = "parent" | "coach";

export type AnnouncementCandidate = {
  userId: string;
  email: string;
  role: "parent" | "coach" | "admin";
  newsEmails: boolean;
  emailVerified: boolean;
  suppressed: boolean;
  parentAccount: boolean;
  publishedNonTestListing: boolean;
  testOnlyParent: boolean;
  approvedCoach: boolean;
  testCoach: boolean;
};

export type AnnouncementRecipient = {
  userId: string;
  email: string;
  audience: AnnouncementAudience;
};

export type AnnouncementCounts = {
  recipientCount: number;
  parents: number;
  coaches: number;
};

export type SendClaim = "claimed" | "already_sent" | "in_flight";

export type AnnouncementStore = {
  loadCandidates(): Promise<AnnouncementCandidate[]>;
  loadCampaign(key: string): Promise<{ subject: string; body: string } | null>;
  saveCampaign(key: string, subject: string, body: string): Promise<"saved" | "exists" | "mismatch">;
  claimSend(key: string, email: string, userId: string): Promise<SendClaim>;
  markSend(key: string, email: string, status: "sent" | "failed"): Promise<void>;
};

export type AnnouncementMailer = (
  to: string,
  copy: { subject: string; text: string },
  unsubscribeUrl: string,
  idempotencyKey: string,
) => Promise<MarketplaceEmailOutcome>;

const PII_CHECK_NOTE =
  "Announcement copy cannot include a child's name stand-in, contact detail, town, or Player #.";

/** True when copy is safe to send. Site URLs and the postal footer are allowed. */
export function announcementCopyIsPrivate(text: string): boolean {
  const stripped = text
    .replace(SITE_URL_RE, " ")
    .replaceAll(ANNOUNCEMENT_POSTAL_ADDRESS, " ");
  return !PII_RE.test(stripped);
}

export function newsUnsubscribePath(token: string): string {
  return `/news-unsubscribe/${token}`;
}

export function signNewsUnsubscribe(userId: string, now = new Date()): string | null {
  return signActionToken({
    purpose: "news-unsubscribe",
    subjectId: NEWS_UNSUBSCRIBE_SUBJECT,
    actorId: userId,
    recordId: NEWS_UNSUBSCRIBE_SUBJECT,
    exp: actionExpiry(now, NEWS_TOKEN_DAYS),
  });
}

export function verifyNewsUnsubscribe(
  token: string,
  now = new Date(),
): { ok: true; userId: string } | { ok: false } {
  const verified = verifyActionToken(token, { purpose: "news-unsubscribe", now });
  if (!verified.ok) return { ok: false };
  if (verified.payload.subjectId !== NEWS_UNSUBSCRIBE_SUBJECT) return { ok: false };
  return { ok: true, userId: verified.payload.actorId };
}

export function announcementFooter(unsubscribeUrl: string): string {
  return [
    "You're getting this because you have a Player Pool account.",
    "To stop Player Pool news emails, use this link. Account emails and match alerts stay on:",
    unsubscribeUrl,
    "",
    `Player Pool, ${ANNOUNCEMENT_POSTAL_ADDRESS}`,
  ].join("\n");
}

export function announcementEmailText(body: string, unsubscribeUrl: string): string {
  return `${body.trim()}\n\n${announcementFooter(unsubscribeUrl)}`;
}

function parentQualifies(row: AnnouncementCandidate): boolean {
  if (!row.parentAccount || row.role !== "parent") return false;
  if (row.publishedNonTestListing) return true;
  return !row.testOnlyParent;
}

function coachQualifies(row: AnnouncementCandidate): boolean {
  return row.role === "coach" && row.approvedCoach && !row.testCoach;
}

/**
 * Recipients for one announcement.
 * Parents: verified parent accounts, including those with a published non-TEST listing.
 * TEST-only parent accounts are left out. Approved coaches who are not TEST profiles are included.
 * Admin accounts, unverified emails, suppressed addresses, news opt-outs, and duplicate emails are left out.
 */
export function selectAnnouncementRecipients(rows: AnnouncementCandidate[]): {
  recipients: AnnouncementRecipient[];
  counts: AnnouncementCounts;
} {
  const parentEmails = new Set<string>();
  const coachEmails = new Set<string>();
  const chosen = new Map<string, AnnouncementRecipient>();

  for (const row of rows) {
    const email = normalizeEmailAddress(row.email);
    if (!email || row.role === "admin") continue;
    if (!row.emailVerified || row.suppressed || !row.newsEmails) continue;
    const parent = parentQualifies(row);
    const coach = coachQualifies(row);
    if (!parent && !coach) continue;
    if (parent) parentEmails.add(email);
    if (coach) coachEmails.add(email);
    if (!chosen.has(email)) {
      chosen.set(email, {
        userId: row.userId,
        email,
        audience: parent ? "parent" : "coach",
      });
    }
  }

  return {
    recipients: [...chosen.values()],
    counts: {
      recipientCount: chosen.size,
      parents: parentEmails.size,
      coaches: coachEmails.size,
    },
  };
}

export function parseAnnouncementBody(body: Record<string, unknown>):
  | { ok: true; key: string; subject: string; text: string; dryRun: boolean }
  | { ok: false; error: string } {
  const key = typeof body.key === "string" ? body.key.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const dryRun = body.dryRun !== false;
  if (!KEY_RE.test(key)) return { ok: false, error: "Send a short announcement key." };
  if (!dryRun && (!subject || !text)) return { ok: false, error: "Send a subject and text." };
  if (subject && !announcementCopyIsPrivate(subject)) return { ok: false, error: PII_CHECK_NOTE };
  if (text && !announcementCopyIsPrivate(text)) return { ok: false, error: PII_CHECK_NOTE };
  if (!dryRun && !announcementCopyIsPrivate(announcementEmailText(text, "https://player-pool.net/news-unsubscribe/token"))) {
    return { ok: false, error: PII_CHECK_NOTE };
  }
  return { ok: true, key, subject, text, dryRun };
}

async function verifiedEmailsByUserId(userIds: string[]): Promise<Map<string, string> | null> {
  if (!process.env.CLERK_SECRET_KEY) return null;
  const verified = new Map<string, string>();
  try {
    const client = await clerkClient();
    for (let index = 0; index < userIds.length; index += 100) {
      const batch = userIds.slice(index, index + 100);
      const { data } = await client.users.getUserList({ userId: batch, limit: 100 });
      for (const user of data) {
        const primary = user.primaryEmailAddress;
        if (primary?.verification?.status === "verified" && primary.emailAddress) {
          verified.set(user.id, normalizeEmailAddress(primary.emailAddress));
        }
      }
    }
    return verified;
  } catch (error) {
    console.error("Could not read Clerk email verification", error instanceof Error ? error.name : "");
    return null;
  }
}

async function loadDbCandidates(): Promise<AnnouncementCandidate[]> {
  const db = getDb();
  if (!db) return [];
  const userRows = await db
    .select({
      userId: users.id,
      email: users.email,
      role: users.role,
      newsEmails: users.newsEmails,
    })
    .from(users);
  const parentRows = await db.select({ userId: parents.userId }).from(parents);
  const parentIds = new Set(parentRows.map((row) => row.userId));
  const playerRows = await db
    .select({
      parentId: players.parentId,
      adminTest: players.adminTest,
      paused: players.paused,
      deletedAt: players.deletedAt,
      status: players.status,
      id: players.id,
    })
    .from(players)
    .where(isNull(players.deletedAt));
  const coachRows = await db
    .select({
      userId: coaches.userId,
      status: coaches.status,
      fullName: coaches.fullName,
      teamName: coaches.teamName,
    })
    .from(coaches);
  const coachById = new Map(coachRows.map((row) => [row.userId, row]));

  const paidOpen = paidListingEnforced()
    ? await paidOpenIds(playerRows.map((row) => row.id))
    : null;

  const listings = new Map<string, { published: boolean; anyReal: boolean; any: boolean }>();
  for (const player of playerRows) {
    const current = listings.get(player.parentId) ?? { published: false, anyReal: false, any: false };
    current.any = true;
    if (!player.adminTest) current.anyReal = true;
    const open = !player.paused && player.status !== "not" && (paidOpen === null || paidOpen.has(player.id));
    if (!player.adminTest && open) current.published = true;
    listings.set(player.parentId, current);
  }

  const verified = await verifiedEmailsByUserId(userRows.map((row) => row.userId));
  if (!verified) {
    throw new Error("Could not confirm verified emails.");
  }

  const candidates: AnnouncementCandidate[] = [];
  for (const row of userRows) {
    const email = normalizeEmailAddress(row.email);
    const clerkEmail = verified.get(row.userId);
    const listing = listings.get(row.userId);
    const coach = coachById.get(row.userId);
    candidates.push({
      userId: row.userId,
      email,
      role: row.role,
      newsEmails: row.newsEmails,
      emailVerified: Boolean(clerkEmail && clerkEmail === email),
      suppressed: email ? await emailIsSuppressed(email) : true,
      parentAccount: parentIds.has(row.userId),
      publishedNonTestListing: Boolean(listing?.published),
      testOnlyParent: Boolean(listing?.any && !listing.anyReal),
      approvedCoach: coach?.status === "approved",
      testCoach: Boolean(coach && (isTestProfileName(coach.fullName) || isTestProfileName(coach.teamName))),
    });
  }
  return candidates;
}

async function paidOpenIds(ids: string[]): Promise<Set<string>> {
  const db = getDb();
  if (!db || ids.length === 0) return new Set();
  const now = new Date();
  const rows = await db
    .select({ playerId: subscriptions.playerId })
    .from(subscriptions)
    .where(
      and(inArray(subscriptions.playerId, ids), isNotNull(subscriptions.paidAt), gt(subscriptions.expiresAt, now)),
    );
  return new Set(rows.map((row) => row.playerId));
}

export function dbAnnouncementStore(): AnnouncementStore {
  return {
    loadCandidates: loadDbCandidates,
    async loadCampaign(key) {
      const db = getDb();
      if (!db) return null;
      const [row] = await db
        .select({ subject: announcementCampaigns.subject, body: announcementCampaigns.body })
        .from(announcementCampaigns)
        .where(eq(announcementCampaigns.key, key))
        .limit(1);
      return row ?? null;
    },
    async saveCampaign(key, subject, body) {
      const db = getDb();
      if (!db) throw new Error("Database is not configured.");
      const existing = await this.loadCampaign(key);
      if (existing) {
        return existing.subject === subject && existing.body === body ? "exists" : "mismatch";
      }
      await db.insert(announcementCampaigns).values({ key, subject, body }).onConflictDoNothing();
      const saved = await this.loadCampaign(key);
      if (!saved) throw new Error("Could not save the announcement.");
      return saved.subject === subject && saved.body === body ? "saved" : "mismatch";
    },
    async claimSend(key, email, userId) {
      const db = getDb();
      if (!db) throw new Error("Database is not configured.");
      const inserted = await db
        .insert(announcementSends)
        .values({ announcementKey: key, email, userId, status: "sending" })
        .onConflictDoNothing()
        .returning({ email: announcementSends.email });
      if (inserted.length > 0) return "claimed";
      const [row] = await db
        .select({ status: announcementSends.status, updatedAt: announcementSends.updatedAt })
        .from(announcementSends)
        .where(and(eq(announcementSends.announcementKey, key), eq(announcementSends.email, email)))
        .limit(1);
      if (row?.status === "sent") return "already_sent";
      if (row?.status === "failed") {
        const updated = await db
          .update(announcementSends)
          .set({ status: "sending", userId, updatedAt: new Date() })
          .where(
            and(
              eq(announcementSends.announcementKey, key),
              eq(announcementSends.email, email),
              eq(announcementSends.status, "failed"),
            ),
          )
          .returning({ email: announcementSends.email });
        return updated.length > 0 ? "claimed" : "in_flight";
      }
      if (row?.status === "sending") {
        const staleBefore = new Date(Date.now() - ANNOUNCEMENT_CLAIM_STALE_MS);
        if (row.updatedAt > staleBefore) return "in_flight";
        const updated = await db
          .update(announcementSends)
          .set({ status: "sending", userId, updatedAt: new Date() })
          .where(
            and(
              eq(announcementSends.announcementKey, key),
              eq(announcementSends.email, email),
              eq(announcementSends.status, "sending"),
              lte(announcementSends.updatedAt, staleBefore),
            ),
          )
          .returning({ email: announcementSends.email });
        return updated.length > 0 ? "claimed" : "in_flight";
      }
      return "in_flight";
    },
    async markSend(key, email, status) {
      const db = getDb();
      if (!db) return;
      await db
        .update(announcementSends)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(announcementSends.announcementKey, key), eq(announcementSends.email, email)));
    },
  };
}

export async function unsubscribeNewsByToken(token: string, now = new Date()): Promise<boolean> {
  const verified = verifyNewsUnsubscribe(token, now);
  if (!verified.ok) return false;
  return setNewsEmails(verified.userId, false);
}

export async function setNewsEmails(userId: string, enabled: boolean): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const [row] = await db
    .update(users)
    .set({ newsEmails: enabled })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return Boolean(row);
}

export async function newsEmailsOn(userId: string): Promise<boolean | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ newsEmails: users.newsEmails })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row ? row.newsEmails : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runAnnouncement(input: {
  key: string;
  subject: string;
  text: string;
  dryRun: boolean;
  store?: AnnouncementStore;
  mailer?: AnnouncementMailer;
  now?: () => number;
  gapMs?: number;
  budgetMs?: number;
}): Promise<
  | { ok: true; dryRun: true; recipientCount: number; parents: number; coaches: number }
  | {
      ok: true;
      dryRun: false;
      sent: number;
      skipped: number;
      failed: number;
      remaining: number;
    }
  | { ok: false; error: string }
> {
  const store = input.store ?? dbAnnouncementStore();
  let candidates: AnnouncementCandidate[];
  try {
    candidates = await store.loadCandidates();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not load recipients." };
  }
  const selected = selectAnnouncementRecipients(candidates);
  if (input.dryRun) {
    return { ok: true, dryRun: true, ...selected.counts };
  }

  const saved = await store.saveCampaign(input.key, input.subject, input.text);
  if (saved === "mismatch") {
    return { ok: false, error: "That announcement key was already used with different copy." };
  }

  const mailer = input.mailer ?? sendNotificationsEmail;
  const clock = input.now ?? Date.now;
  const started = clock();
  const gapMs = input.gapMs ?? ANNOUNCEMENT_SEND_GAP_MS;
  const budgetMs = input.budgetMs ?? ANNOUNCEMENT_TIME_BUDGET_MS;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let remaining = 0;

  for (const recipient of selected.recipients) {
    if (clock() - started >= budgetMs) {
      remaining += 1;
      continue;
    }
    const claim = await store.claimSend(input.key, recipient.email, recipient.userId);
    if (claim !== "claimed") {
      skipped += 1;
      continue;
    }
    const token = signNewsUnsubscribe(recipient.userId);
    const unsubscribeUrl = token ? absoluteUrl(newsUnsubscribePath(token), siteOrigin()) : null;
    if (!token || !unsubscribeUrl) {
      await store.markSend(input.key, recipient.email, "failed");
      failed += 1;
      continue;
    }
    const text = announcementEmailText(input.text, unsubscribeUrl);
    if (!announcementCopyIsPrivate(text) || !announcementCopyIsPrivate(input.subject)) {
      await store.markSend(input.key, recipient.email, "failed");
      failed += 1;
      continue;
    }
    const outcome = await mailer(
      recipient.email,
      { subject: input.subject, text },
      unsubscribeUrl,
      `announcement:${input.key}:${recipient.email}`,
    );
    if (outcome === "sent") {
      await store.markSend(input.key, recipient.email, "sent");
      sent += 1;
    } else if (outcome === "suppressed") {
      await store.markSend(input.key, recipient.email, "sent");
      skipped += 1;
    } else {
      await store.markSend(input.key, recipient.email, "failed");
      failed += 1;
    }
    if (gapMs > 0) await sleep(gapMs);
  }

  return { ok: true, dryRun: false, sent, skipped, failed, remaining };
}
