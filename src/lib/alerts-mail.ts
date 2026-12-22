import { eq } from "drizzle-orm";
import { coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { welcomeGreeting } from "@/lib/coach-welcome";
import { emailIsSuppressed } from "@/lib/email-suppression";
import { resendEmailBody } from "@/lib/email-layout";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { NEARBY_MILES } from "@/lib/county-distance";
import { supportEmail } from "@/lib/legal";

/** Public transactional From address. Resend still needs RESEND_API_KEY. */
export const ALERTS_FROM_EMAIL = "Player Pool <alerts@player-pool.net>";

export const COACH_APPLICATION_RECEIVED_SUBJECT = "We received your Player Pool coach application";
export const COACH_DECLINED_SUBJECT = "Update on your Player Pool coach application";
export const COACH_INFO_REQUEST_SUBJECT = "We need a little more for your Player Pool application";
export const NEED_POSTED_SUBJECT = "Your open spot is live on Player Pool";
export const NEED_EXPIRY_REMINDER_SUBJECT = "Still need players? Extend your spot in one click";

export type CoachEmailOutcome = "sent" | "not_configured" | "failed" | "suppressed";

/** Send an account email from alerts@player-pool.net, with HTML and a plain-text fallback. Never throws. */
export async function sendAlertsEmail(
  to: string,
  copy: { subject: string; text: string },
): Promise<CoachEmailOutcome> {
  const key = process.env["RESEND_API_KEY"]?.trim();
  if (!key || !to.trim()) {
    console.info("Player Pool alert email skipped (RESEND_API_KEY is not set).");
    return "not_configured";
  }
  if (await emailIsSuppressed(to)) {
    console.info("Player Pool alert email skipped (address is suppressed).");
    return "suppressed";
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        resendEmailBody({
          from: ALERTS_FROM_EMAIL,
          to,
          subject: copy.subject,
          text: copy.text,
        }),
      ),
    });
    if (!response.ok) {
      console.error("Player Pool alert email failed", response.status);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Player Pool alert email failed", error instanceof Error ? error.name : "");
    return "failed";
  }
}

export function coachApplicationReceivedCopy(input: {
  fullName: string;
  support: string;
}): { subject: string; text: string } {
  const text = [
    welcomeGreeting(input.fullName),
    "",
    "We received your coach application for Player Pool.",
    "",
    "Approval is done by hand and usually takes 24–48 hours. We'll email you either way once it's reviewed. You won't see player profiles until you're approved.",
    "",
    `If you need to add something, write us at ${input.support}.`,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: COACH_APPLICATION_RECEIVED_SUBJECT, text };
}

export function coachDeclinedCopy(input: {
  fullName: string;
  support: string;
  reason?: string;
}): { subject: string; text: string } {
  const note = input.reason?.trim();
  const text = [
    welcomeGreeting(input.fullName),
    "",
    "We reviewed your coach application and couldn't approve it right now.",
    "",
    ...(note ? ["Note from review:", note, ""] : []),
    `If you think this is a mistake, or you have updated proof that you coach the team, write us at ${input.support} and we'll take another look.`,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: COACH_DECLINED_SUBJECT, text };
}

export function coachInfoRequestCopy(input: {
  fullName: string;
  note: string;
  pendingLink: string;
  support: string;
}): { subject: string; text: string } {
  const text = [
    welcomeGreeting(input.fullName),
    "",
    "We started reviewing your coach application and need a bit more before we can finish:",
    "",
    input.note.trim(),
    "",
    "You can read this on your application page and send the details from there:",
    input.pendingLink,
    "",
    `Or write us at ${input.support}.`,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: COACH_INFO_REQUEST_SUBJECT, text };
}

export function needPostedCopy(input: {
  title: string;
  link: string;
  closesOnLabel: string;
}): { subject: string; text: string } {
  const text = [
    "Your open spot is live on the Coach Needs Board.",
    "",
    input.title,
    input.link,
    "",
    `It closes on ${input.closesOnLabel}.`,
    "",
    `If new-player emails are on, we email you when a new player within about ${NEARBY_MILES} miles matches this Need on age group and position, and on skill level when this Need lists one.`,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: NEED_POSTED_SUBJECT, text };
}

export function needExpiryReminderCopy(input: {
  title: string;
  closesOnLabel: string;
  extendLink: string;
  needLink: string;
}): { subject: string; text: string } {
  const text = [
    `Your open spot "${input.title}" closes on ${input.closesOnLabel}.`,
    "",
    "Still need players? Extend your spot by 14 days in one click:",
    input.extendLink,
    "",
    "Or open the spot:",
    input.needLink,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: NEED_EXPIRY_REMINDER_SUBJECT, text };
}

export async function deliverCoachApplicationReceived(email: string, fullName: string): Promise<void> {
  try {
    await sendAlertsEmail(email, coachApplicationReceivedCopy({ fullName, support: supportEmail() }));
  } catch (error) {
    console.error("Could not send the coach application confirmation", error instanceof Error ? error.name : "");
  }
}

export async function deliverCoachDeclined(coachId: string, reason: string): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const [row] = await db
      .select({ email: users.email, fullName: coaches.fullName })
      .from(coaches)
      .innerJoin(users, eq(users.id, coaches.userId))
      .where(eq(coaches.userId, coachId))
      .limit(1);
    if (!row?.email) return;
    await sendAlertsEmail(row.email, coachDeclinedCopy({ fullName: row.fullName, support: supportEmail(), reason }));
  } catch (error) {
    console.error("Could not send the coach declined email", error instanceof Error ? error.name : "");
  }
}

export async function deliverCoachInfoRequest(coachId: string, note: string): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const [row] = await db
      .select({ email: users.email, fullName: coaches.fullName })
      .from(coaches)
      .innerJoin(users, eq(users.id, coaches.userId))
      .where(eq(coaches.userId, coachId))
      .limit(1);
    const pendingLink = absoluteUrl("/coach/pending", siteOrigin());
    if (!row?.email || !pendingLink) return;
    await sendAlertsEmail(
      row.email,
      coachInfoRequestCopy({ fullName: row.fullName, note, pendingLink, support: supportEmail() }),
    );
  } catch (error) {
    console.error("Could not send the coach info-request email", error instanceof Error ? error.name : "");
  }
}

export async function deliverNeedPosted(input: {
  to: string;
  title: string;
  link: string;
  closesOnLabel: string;
}): Promise<CoachEmailOutcome> {
  return sendAlertsEmail(input.to, needPostedCopy(input));
}

export async function deliverNeedExpiryReminder(input: {
  to: string;
  title: string;
  closesOnLabel: string;
  extendLink: string;
  needLink: string;
}): Promise<CoachEmailOutcome> {
  return sendAlertsEmail(input.to, needExpiryReminderCopy(input));
}
