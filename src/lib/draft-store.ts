import { randomBytes } from "node:crypto";
import { and, eq, isNotNull, isNull, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { signupDrafts, users } from "@/db/schema";
import { getDb } from "@/db";
import { sendAlertsEmail } from "@/lib/alerts-mail";
import {
  canSendDraftResumeReminder,
  canSendRequestedDraftResume,
  draftDeleteUrl,
  draftFinishLaterCopy,
  draftResumeReminderCopy,
  draftResumeUrl,
  signDraftDeleteToken,
  signDraftResumeToken,
} from "@/lib/draft-resume";
import { siteOrigin } from "@/lib/launch";
import { sendNotificationsEmail } from "@/lib/marketplace-mail";
import { hashKeyPart, consumeRateLimits } from "@/lib/rate-limit";
import {
  DRAFT_RESUME_COOKIE,
  RESCUE_PURPOSE,
  canSendRescue,
  coachDraftPayload,
  normalizeDraftEmail,
  parentDraftPayload,
  rescueEmailCopy,
  resumeEmailCopy,
  type CoachDraftPayload,
  type DraftAudience,
  type ParentDraftPayload,
} from "@/lib/signup-draft";

const HOUR_MS = 60 * 60 * 1000;

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Query token wins. The resume cookie is the backup after Clerk drops the query. */
export async function draftResumeToken(explicit: string | undefined): Promise<string | undefined> {
  if (explicit && /^[A-Za-z0-9_-]{20,}$/.test(explicit)) return explicit;
  const jar = await cookies();
  const value = jar.get(DRAFT_RESUME_COOKIE)?.value;
  return value && /^[A-Za-z0-9_-]{20,}$/.test(value) ? value : undefined;
}

function resumeUrl(token: string): string {
  return `${siteOrigin()}/resume/${token}`;
}

function unsubscribeUrl(token: string): string {
  return `${siteOrigin()}/unsubscribe/rescue/${token}`;
}

export type OpenDraft = {
  id: string;
  token: string;
  audience: DraftAudience;
  step: string;
  email: string | null;
  parent: ParentDraftPayload | null;
  coach: CoachDraftPayload | null;
};

export async function saveSignupDraft(input: {
  audience: DraftAudience;
  userId: string | null;
  email: string | null;
  step: string;
  payload: ParentDraftPayload | CoachDraftPayload;
  rescueOptIn: boolean;
  ip: string | null;
  sendResumeEmail?: boolean;
}): Promise<{ ok: true; token: string; emailed: boolean } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const email = normalizeDraftEmail(input.email);
  const payload = input.audience === "parent" ? parentDraftPayload(input.payload) : coachDraftPayload(input.payload);
  try {
    const existing = input.userId
      ? await db
          .select()
          .from(signupDrafts)
          .where(
            and(
              eq(signupDrafts.userId, input.userId),
              eq(signupDrafts.audience, input.audience),
              isNull(signupDrafts.completedAt),
            ),
          )
          .limit(1)
      : email
        ? await db
            .select()
            .from(signupDrafts)
            .where(
              and(eq(signupDrafts.email, email), eq(signupDrafts.audience, input.audience), isNull(signupDrafts.completedAt)),
            )
            .limit(1)
        : [];
    const current = existing[0];
    if (!current && !input.userId) {
      const allowed = await consumeRateLimits([
        { key: `draft:ip:${hashKeyPart(input.ip ?? "unknown")}`, limit: 5, windowMs: HOUR_MS },
        { key: "draft:global:hour", limit: 30, windowMs: HOUR_MS },
      ]);
      if (!allowed) return { ok: false, error: "Too many saved sign-ups from this network. Try again later." };
    }
    const now = new Date();
    const token = current?.token ?? newToken();
    const unsubscribeToken = current?.unsubscribeToken ?? newToken();
    const optInAt = input.rescueOptIn ? (current?.rescueOptInAt ?? now) : (current?.rescueOptInAt ?? null);
    if (current) {
      await db
        .update(signupDrafts)
        .set({
          email: email ?? current.email,
          step: input.step,
          payload,
          rescueOptIn: current.rescueOptIn || input.rescueOptIn,
          rescueOptInAt: optInAt,
          rescuePurpose: current.rescueOptIn || input.rescueOptIn ? RESCUE_PURPOSE : current.rescuePurpose,
          updatedAt: now,
          userId: input.userId ?? current.userId,
        })
        .where(eq(signupDrafts.id, current.id));
    } else {
      await db.insert(signupDrafts).values({
        token,
        audience: input.audience,
        userId: input.userId,
        email,
        step: input.step,
        payload,
        rescueOptIn: input.rescueOptIn,
        rescueOptInAt: input.rescueOptIn ? now : null,
        rescuePurpose: input.rescueOptIn ? RESCUE_PURPOSE : null,
        unsubscribeToken,
        updatedAt: now,
      });
    }
    const address = email ?? current?.email ?? (input.userId ? await emailForUser(input.userId) : null);
    let emailed = false;
    if (input.sendResumeEmail !== false && address && !current?.resumeSentAt) {
      const outcome = await sendAlertsEmail(address, resumeEmailCopy({ resumeUrl: resumeUrl(token) }));
      if (outcome === "sent") {
        await db.update(signupDrafts).set({ resumeSentAt: now }).where(eq(signupDrafts.token, token));
        emailed = true;
      }
    }
    return { ok: true, token, emailed };
  } catch (error) {
    console.error("Could not save a sign-up draft", error instanceof Error ? error.name : "");
    return { ok: false, error: "Could not save this draft." };
  }
}

async function emailForUser(userId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return normalizeDraftEmail(row?.email ?? null);
}

export async function loadSignupDraft(input: {
  audience: DraftAudience;
  token?: string | null;
  userId?: string | null;
  userEmail?: string | null;
}): Promise<OpenDraft | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const token = input.token?.trim() || "";
    const row = token
      ? (
          await db.select().from(signupDrafts).where(eq(signupDrafts.token, token)).limit(1)
        )[0]
      : input.userId
        ? (
            await db
              .select()
              .from(signupDrafts)
              .where(
                and(
                  eq(signupDrafts.userId, input.userId),
                  eq(signupDrafts.audience, input.audience),
                  isNull(signupDrafts.completedAt),
                ),
              )
              .limit(1)
          )[0]
        : undefined;
    if (!row || row.completedAt || row.audience !== input.audience) return null;
    if (Date.now() - row.updatedAt.getTime() > 14 * 24 * 60 * 60 * 1000) return null;
    if (row.userId && input.userId && row.userId !== input.userId) return null;
    if (row.userId && !input.userId) return null;
    if (!row.userId && input.userId && row.email) {
      const userEmail = input.userEmail ?? (await emailForUser(input.userId));
      if (userEmail && normalizeDraftEmail(row.email) !== userEmail) return null;
      await db.update(signupDrafts).set({ userId: input.userId }).where(eq(signupDrafts.id, row.id));
    }
    return {
      id: row.id,
      token: row.token,
      audience: input.audience,
      step: row.step,
      email: normalizeDraftEmail(row.email),
      parent: input.audience === "parent" ? parentDraftPayload(row.payload) : null,
      coach: input.audience === "coach" ? coachDraftPayload(row.payload) : null,
    };
  } catch (error) {
    console.error("Could not load a sign-up draft", error instanceof Error ? error.name : "");
    return null;
  }
}

export async function attachDraftsToUser(userId: string, email: string, audience: DraftAudience): Promise<void> {
  const db = getDb();
  const normalized = normalizeDraftEmail(email);
  if (!db || !normalized) return;
  try {
    await db
      .update(signupDrafts)
      .set({ userId })
      .where(
        and(
          eq(signupDrafts.email, normalized),
          eq(signupDrafts.audience, audience),
          isNull(signupDrafts.userId),
          isNull(signupDrafts.completedAt),
        ),
      );
  } catch (error) {
    console.error("Could not attach a sign-up draft", error instanceof Error ? error.name : "");
  }
}

export async function completeSignupDraft(userId: string, audience: DraftAudience): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db
      .update(signupDrafts)
      .set({ completedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(signupDrafts.userId, userId), eq(signupDrafts.audience, audience), isNull(signupDrafts.completedAt)));
  } catch (error) {
    console.error("Could not close a sign-up draft", error instanceof Error ? error.name : "");
  }
}

export async function unsubscribeRescue(token: string): Promise<boolean> {
  const db = getDb();
  if (!db || !token) return false;
  try {
    const rows = await db
      .update(signupDrafts)
      .set({ unsubscribedAt: new Date() })
      .where(eq(signupDrafts.unsubscribeToken, token))
      .returning({ id: signupDrafts.id });
    return rows.length > 0;
  } catch (error) {
    console.error("Could not unsubscribe a rescue email", error instanceof Error ? error.name : "");
    return false;
  }
}

export const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** Delete unfinished drafts older than 14 days. Completed drafts stay until the account is removed. */
export async function purgeStaleSignupDrafts(now = new Date()): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  try {
    const cutoff = new Date(now.getTime() - DRAFT_MAX_AGE_MS);
    const rows = await db
      .delete(signupDrafts)
      .where(and(isNull(signupDrafts.completedAt), lt(signupDrafts.updatedAt, cutoff)))
      .returning({ id: signupDrafts.id });
    return rows.length;
  } catch (error) {
    console.error("Could not purge stale sign-up drafts", error instanceof Error ? error.name : "");
    return 0;
  }
}

/** Staff-triggered. One email per opted-in unfinished draft. No schedule. */
export async function sendDueRescueEmails(now = new Date()): Promise<{ sent: number; skipped: number }> {
  const db = getDb();
  if (!db) return { sent: 0, skipped: 0 };
  let sent = 0;
  let skipped = 0;
  try {
    const rows = await db.select().from(signupDrafts).where(isNull(signupDrafts.completedAt));
    for (const row of rows) {
      const address = normalizeDraftEmail(row.email) ?? (row.userId ? await emailForUser(row.userId) : null);
      const due = canSendRescue(
        {
          rescueOptIn: row.rescueOptIn,
          rescueOptInAt: row.rescueOptInAt,
          rescueSentAt: row.rescueSentAt,
          resumeSentAt: row.resumeSentAt,
          unsubscribedAt: row.unsubscribedAt,
          completedAt: row.completedAt,
          updatedAt: row.updatedAt,
          hasAddress: Boolean(address),
        },
        now,
      );
      if (!due || !address) {
        if (row.rescueOptIn && !row.rescueSentAt && !row.unsubscribedAt) skipped += 1;
        continue;
      }
      const outcome = await sendAlertsEmail(
        address,
        rescueEmailCopy({
          resumeUrl: resumeUrl(row.token),
          unsubscribeUrl: unsubscribeUrl(row.unsubscribeToken),
        }),
      );
      if (outcome !== "sent") {
        skipped += 1;
        continue;
      }
      await db.update(signupDrafts).set({ rescueSentAt: now }).where(eq(signupDrafts.id, row.id));
      sent += 1;
    }
  } catch (error) {
    console.error("Could not send rescue emails", error instanceof Error ? error.name : "");
  }
  return { sent, skipped };
}

function unsubscribeRescueUrl(token: string): string {
  return `${siteOrigin()}/unsubscribe/rescue/${token}`;
}

/** Load one unfinished parent draft by its row id. Used only after a signed resume token checks out. */
export async function loadSignupDraftById(draftId: string): Promise<OpenDraft | null> {
  const db = getDb();
  if (!db || !draftId) return null;
  try {
    const [row] = await db.select().from(signupDrafts).where(eq(signupDrafts.id, draftId)).limit(1);
    if (!row || row.completedAt || row.audience !== "parent") return null;
    if (Date.now() - row.updatedAt.getTime() > DRAFT_MAX_AGE_MS) return null;
    return {
      id: row.id,
      token: row.token,
      audience: "parent",
      step: row.step,
      email: normalizeDraftEmail(row.email),
      parent: parentDraftPayload(row.payload),
      coach: null,
    };
  } catch (error) {
    console.error("Could not load a sign-up draft", error instanceof Error ? error.name : "");
    return null;
  }
}

/** Delete one unfinished draft. The signed delete link is the only public path. */
export async function deleteSignupDraftById(draftId: string): Promise<boolean> {
  const db = getDb();
  if (!db || !draftId) return false;
  try {
    const rows = await db
      .delete(signupDrafts)
      .where(and(eq(signupDrafts.id, draftId), isNull(signupDrafts.completedAt)))
      .returning({ id: signupDrafts.id });
    return rows.length > 0;
  } catch (error) {
    console.error("Could not delete a sign-up draft", error instanceof Error ? error.name : "");
    return false;
  }
}

/**
 * One reminder per unfinished parent draft, about an hour after the email is saved.
 * Hobby Vercel plans allow two daily crons, so this piggybacks on those jobs.
 */
export async function sendDueDraftResumeReminders(now = new Date()): Promise<{ sent: number; skipped: number }> {
  const db = getDb();
  if (!db) return { sent: 0, skipped: 0 };
  let sent = 0;
  let skipped = 0;
  try {
    const rows = await db.select().from(signupDrafts).where(isNull(signupDrafts.completedAt));
    for (const row of rows) {
      const address = normalizeDraftEmail(row.email) ?? (row.userId ? await emailForUser(row.userId) : null);
      const due = canSendDraftResumeReminder(
        {
          email: address,
          resumeSentAt: row.resumeSentAt,
          rescueSentAt: row.rescueSentAt,
          unsubscribedAt: row.unsubscribedAt,
          completedAt: row.completedAt,
          updatedAt: row.updatedAt,
          audience: row.audience,
        },
        now,
      );
      if (!due || !address) {
        if (row.audience === "parent" && address && !row.resumeSentAt && !row.completedAt) skipped += 1;
        continue;
      }
      const resumeToken = signDraftResumeToken(row.id, now);
      const deleteToken = signDraftDeleteToken(row.id, now);
      if (!resumeToken || !deleteToken) {
        skipped += 1;
        continue;
      }
      const copy = draftResumeReminderCopy({
        resumeUrl: draftResumeUrl(resumeToken),
        unsubscribeUrl: unsubscribeRescueUrl(row.unsubscribeToken),
        deleteUrl: draftDeleteUrl(deleteToken),
      });
      const outcome = await sendNotificationsEmail(address, copy, unsubscribeRescueUrl(row.unsubscribeToken));
      if (outcome !== "sent") {
        skipped += 1;
        continue;
      }
      await db.update(signupDrafts).set({ resumeSentAt: now }).where(eq(signupDrafts.id, row.id));
      sent += 1;
    }
  } catch (error) {
    console.error("Could not send draft resume reminders", error instanceof Error ? error.name : "");
  }
  return { sent, skipped };
}

export async function countDraftResumeReminders(): Promise<{ sent: number }> {
  const db = getDb();
  if (!db) return { sent: 0 };
  try {
    const rows = await db
      .select({ id: signupDrafts.id })
      .from(signupDrafts)
      .where(and(eq(signupDrafts.audience, "parent"), isNotNull(signupDrafts.resumeSentAt)));
    return { sent: rows.length };
  } catch (error) {
    console.error("Could not count draft resume reminders", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

export type RequestedDraftResumeResult =
  | { ok: true; sent: boolean; alreadySent: boolean }
  | { ok: false; error: string; unsubscribed?: boolean };

/**
 * Email the existing signed resume link for one unfinished parent draft.
 * Counts as the one unfinished-listing email, so the later automatic reminder does not send.
 */
export async function sendRequestedParentDraftResume(
  token: string,
  now = new Date(),
): Promise<RequestedDraftResumeResult> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  if (!token) return { ok: false, error: "Could not save this draft." };
  try {
    const [row] = await db.select().from(signupDrafts).where(eq(signupDrafts.token, token)).limit(1);
    if (!row || row.audience !== "parent" || row.completedAt) {
      return { ok: false, error: "Could not save this draft." };
    }
    if (Date.now() - row.updatedAt.getTime() > DRAFT_MAX_AGE_MS) {
      return { ok: false, error: "That sign-up is no longer saved. Start again from the sign-up page." };
    }
    const address = normalizeDraftEmail(row.email) ?? (row.userId ? await emailForUser(row.userId) : null);
    if (row.unsubscribedAt) {
      return { ok: false, error: "We will not email this sign-up. You unsubscribed.", unsubscribed: true };
    }
    if (row.resumeSentAt || row.rescueSentAt) {
      return { ok: true, sent: false, alreadySent: true };
    }
    const due = canSendRequestedDraftResume({
      email: address,
      resumeSentAt: row.resumeSentAt,
      rescueSentAt: row.rescueSentAt,
      unsubscribedAt: row.unsubscribedAt,
      completedAt: row.completedAt,
      audience: row.audience,
    });
    if (!due || !address) return { ok: false, error: "Enter a valid email address." };
    const resumeToken = signDraftResumeToken(row.id, now);
    const deleteToken = signDraftDeleteToken(row.id, now);
    if (!resumeToken || !deleteToken) return { ok: false, error: "Could not send the link. Try again later." };
    const copy = draftFinishLaterCopy({
      resumeUrl: draftResumeUrl(resumeToken),
      unsubscribeUrl: unsubscribeRescueUrl(row.unsubscribeToken),
      deleteUrl: draftDeleteUrl(deleteToken),
    });
    const outcome = await sendNotificationsEmail(address, copy, unsubscribeRescueUrl(row.unsubscribeToken));
    if (outcome === "suppressed") {
      return { ok: false, error: "We cannot email that address." };
    }
    if (outcome !== "sent") {
      return { ok: false, error: "Could not send the link. Try again later." };
    }
    await db.update(signupDrafts).set({ resumeSentAt: now }).where(eq(signupDrafts.id, row.id));
    return { ok: true, sent: true, alreadySent: false };
  } catch (error) {
    console.error("Could not send a finish-later resume link", error instanceof Error ? error.name : "");
    return { ok: false, error: "Could not send the link. Try again later." };
  }
}
