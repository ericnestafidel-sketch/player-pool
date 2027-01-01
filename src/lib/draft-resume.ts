/**
 * Signed, expiring resume links for an unfinished parent listing.
 * A token reopens one draft. It does not sign anyone in.
 */

import { actionExpiry, signActionToken, verifyActionToken } from "@/lib/action-token";
import { siteOrigin } from "@/lib/launch";

export const DRAFT_RESUME_STALL_MS = 60 * 60 * 1000;
export const DRAFT_RESUME_TOKEN_DAYS = 7;
export const DRAFT_RESUME_REMINDER_SUBJECT = "Your Player Pool listing is almost done";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type DraftResumeReminder = {
  email: string | null;
  resumeSentAt: Date | null;
  rescueSentAt: Date | null;
  unsubscribedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
  audience: string;
};

/** One reminder, about an hour after the email is saved, never after finish, unsubscribe, or a prior send. */
export function canSendDraftResumeReminder(draft: DraftResumeReminder, now: Date): boolean {
  if (draft.audience !== "parent") return false;
  if (!draft.email) return false;
  if (draft.resumeSentAt || draft.rescueSentAt || draft.unsubscribedAt || draft.completedAt) return false;
  return now.getTime() - draft.updatedAt.getTime() >= DRAFT_RESUME_STALL_MS;
}

export type RequestedDraftResume = {
  email: string | null;
  resumeSentAt: Date | null;
  rescueSentAt: Date | null;
  unsubscribedAt: Date | null;
  completedAt: Date | null;
  audience: string;
};

/**
 * A parent-requested finish-later link uses the same one-email budget as the
 * unfinished-listing reminder. Send immediately, never after finish, unsubscribe,
 * or a prior resume or rescue email.
 */
export function canSendRequestedDraftResume(draft: RequestedDraftResume): boolean {
  if (draft.audience !== "parent") return false;
  if (!draft.email) return false;
  if (draft.resumeSentAt || draft.rescueSentAt || draft.unsubscribedAt || draft.completedAt) return false;
  return true;
}

export function signDraftResumeToken(draftId: string, now = new Date()): string | null {
  if (!UUID_RE.test(draftId)) return null;
  return signActionToken({
    purpose: "draft-resume",
    subjectId: draftId,
    actorId: "parent",
    recordId: draftId,
    exp: actionExpiry(now, DRAFT_RESUME_TOKEN_DAYS),
  });
}

export function signDraftDeleteToken(draftId: string, now = new Date()): string | null {
  if (!UUID_RE.test(draftId)) return null;
  return signActionToken({
    purpose: "draft-delete",
    subjectId: draftId,
    actorId: "parent",
    recordId: draftId,
    exp: actionExpiry(now, DRAFT_RESUME_TOKEN_DAYS),
  });
}

export function verifyDraftResumeToken(
  token: string,
  now = new Date(),
): { ok: true; draftId: string } | { ok: false; reason: "invalid" | "expired" | "purpose" } {
  const verified = verifyActionToken(token, { purpose: "draft-resume", now });
  if (!verified.ok) return verified;
  if (verified.payload.subjectId !== verified.payload.recordId) return { ok: false, reason: "invalid" };
  return { ok: true, draftId: verified.payload.subjectId };
}

export function verifyDraftDeleteToken(
  token: string,
  now = new Date(),
): { ok: true; draftId: string } | { ok: false; reason: "invalid" | "expired" | "purpose" } {
  const verified = verifyActionToken(token, { purpose: "draft-delete", now });
  if (!verified.ok) return verified;
  if (verified.payload.subjectId !== verified.payload.recordId) return { ok: false, reason: "invalid" };
  return { ok: true, draftId: verified.payload.subjectId };
}

export function draftResumeUrl(token: string): string {
  return `${siteOrigin()}/resume-draft/${token}`;
}

export function draftDeleteUrl(token: string): string {
  return `${siteOrigin()}/draft/delete/${token}`;
}

export const DRAFT_FINISH_LATER_SUBJECT = "Your Player Pool listing link";

export function draftFinishLaterCopy(input: {
  resumeUrl: string;
  unsubscribeUrl: string;
  deleteUrl: string;
}): { subject: string; text: string } {
  const text = [
    "You asked for a link to finish your Player Pool listing later.",
    "",
    "Use this link to return to the same draft and finish. It does not start over, and it does not sign anyone in.",
    input.resumeUrl,
    "",
    "This email does not include a player's name or any contact information. The link expires in 7 days and only reopens this draft.",
    "",
    "This is the one unfinished-listing email for this draft. We will not send another reminder.",
    "",
    "Stop this email:",
    input.unsubscribeUrl,
    "",
    "Delete this draft:",
    input.deleteUrl,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: DRAFT_FINISH_LATER_SUBJECT, text };
}

export function draftResumeReminderCopy(input: {
  resumeUrl: string;
  unsubscribeUrl: string;
  deleteUrl: string;
}): { subject: string; text: string } {
  const text = [
    "Your Player Pool listing is almost done.",
    "",
    "Use this link to return to the same draft and finish. It does not start over, and it does not sign anyone in.",
    input.resumeUrl,
    "",
    "This email does not include a player's name or any contact information. The link expires in 7 days and only reopens this draft.",
    "",
    "Stop this reminder:",
    input.unsubscribeUrl,
    "",
    "Delete this draft:",
    input.deleteUrl,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: DRAFT_RESUME_REMINDER_SUBJECT, text };
}

/** Copy must stay free of child details and contact info. Links are allowed. */
export function draftResumeCopyIsPrivate(text: string): boolean {
  if (/player\s*#/i.test(text)) return false;
  const withoutUrls = text.replace(/https?:\/\/\S+/g, "");
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(withoutUrls)) return false;
  if (/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/.test(withoutUrls)) return false;
  return true;
}
