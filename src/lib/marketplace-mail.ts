import { emailIsSuppressed } from "@/lib/email-suppression";
import { resendEmailBody } from "@/lib/email-layout";

/** Phase 2 filled-check and reply-nudge mail. Separate from alerts@ so those stay unchanged. */
export const NOTIFICATIONS_FROM_EMAIL = "Player Pool <notifications@player-pool.net>";

export type MarketplaceEmailOutcome = "sent" | "not_configured" | "failed" | "suppressed";

const PII_RE =
  /player\s*#|@[a-z0-9.-]+\.[a-z]{2,}|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\btown\b|\bphone\b|\bemail address\b/i;

/** True when copy has no child name stand-in, contact detail, town, or Player #. */
export function marketplaceCopyIsPrivate(text: string): boolean {
  return !PII_RE.test(text);
}

export async function sendNotificationsEmail(
  to: string,
  copy: { subject: string; text: string },
  unsubscribeUrl?: string,
  idempotencyKey?: string,
): Promise<MarketplaceEmailOutcome> {
  const key = process.env["RESEND_API_KEY"]?.trim();
  if (!key || !to.trim()) {
    console.info("Player Pool notification email skipped (RESEND_API_KEY is not set).");
    return "not_configured";
  }
  if (await emailIsSuppressed(to)) {
    console.info("Player Pool notification email skipped (address is suppressed).");
    return "suppressed";
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(
        resendEmailBody({
          from: NOTIFICATIONS_FROM_EMAIL,
          to,
          subject: copy.subject,
          text: copy.text,
          headers: unsubscribeUrl
            ? {
                "List-Unsubscribe": `<${unsubscribeUrl}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              }
            : undefined,
        }),
      ),
    });
    if (!response.ok) {
      console.error("Player Pool notification email failed", response.status);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Player Pool notification email failed", error instanceof Error ? error.name : "");
    return "failed";
  }
}

export function needFillCheckCopy(input: {
  ageGroup: string;
  county: string;
  filledLink: string;
  openLink: string;
  reminder?: boolean;
}): { subject: string; text: string } {
  const age = input.ageGroup.trim() || "open";
  const county = input.county.trim() || "your";
  const subject = input.reminder
    ? `Still looking for the ${age} spot?`
    : `Did you fill the ${age} spot?`;
  const text = [
    input.reminder
      ? `Checking once more: did you fill your ${age} spot in ${county} County?`
      : `Did you fill your ${age} spot in ${county} County?`,
    "",
    "Yes, filled:",
    input.filledLink,
    "",
    "No, still looking:",
    input.openLink,
    "",
    "Opening a link asks you to confirm. Nothing changes until you press the button.",
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject, text };
}

export function needFilledConfirmCopy(input: {
  ageGroup: string;
  undoLink: string;
}): { subject: string; text: string } {
  const age = input.ageGroup.trim() || "open";
  const text = [
    `Your ${age} spot is off the board.`,
    "",
    "If that was a misclick, or the player fell through, you can put it back for 7 days:",
    input.undoLink,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: `Your ${age} spot is off the board`, text };
}

export function contactNudgeCopy(input: { inboxLink: string; declineLink: string }): {
  subject: string;
  text: string;
} {
  const text = [
    "Still interested? Someone is waiting on your reply in Player Pool.",
    "",
    "Reply:",
    input.inboxLink,
    "",
    "Not a fit:",
    input.declineLink,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: "Still interested? A reply is waiting", text };
}

export function contactSentCopy(input: { inboxLink: string }): { subject: string; text: string } {
  const text = [
    "Sent. We'll tell you when they reply.",
    "",
    input.inboxLink,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: "Your Player Pool message was sent", text };
}

export function contactDeclinedCopy(input: { inboxLink: string }): { subject: string; text: string } {
  const text = [
    "The other person marked this conversation as not a fit. You do not need to wait on a reply.",
    "",
    input.inboxLink,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: "That Player Pool conversation was closed", text };
}

export function contactRepliedCopy(input: { inboxLink: string }): { subject: string; text: string } {
  const text = ["They replied on Player Pool.", "", input.inboxLink, "", "The Player Pool team"].join("\n");
  return { subject: "You have a reply on Player Pool", text };
}
