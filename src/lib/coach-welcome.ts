import { and, asc, eq, isNull } from "drizzle-orm";
import { coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { coachReferralsEnabled, invitePath, welcomeInviteLine } from "@/lib/referral-rules";
import { NEARBY_MILES } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { coachEmailConfigured, sendCoachEmailOutcome, unsubscribePath } from "@/lib/new-player-alert";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";

export const COACH_WELCOME_SUBJECT = "Welcome to Player Pool, you're approved";

/** A coach's own first name, only when it looks like a plain name. Otherwise a generic greeting. */
export function welcomeGreeting(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[A-Za-z][A-Za-z'’-]{0,29}$/.test(first) ? `Hi ${first},` : "Hi there,";
}

/**
 * Welcome email for a newly approved coach. It explains the site, the Needs Board, the launch phase,
 * and the new-player emails. No player data, no counts, no affiliations. Signed by the team.
 */
export function coachWelcomeCopy(input: {
  fullName: string;
  searchLink: string;
  /** Deep link to post the first open spot. Primary action in the approval email. */
  postLink: string;
  boardLink: string;
  contactLink: string;
  settingsLink: string;
  unsubscribeUrl: string;
  /** True when this coach holds a Founding Coach badge. */
  founding?: boolean;
  /** One invite line. Omitted until coach-facing referrals are turned on. */
  inviteLine?: string;
  /**
   * True while free launch spots remain (the default). False switches the launch-phase wording to
   * neutral wording once the free launch spots are used.
   */
  launchPhase?: boolean;
}): { subject: string; text: string } {
  const launchPhase = input.launchPhase ?? true;
  const text = [
    welcomeGreeting(input.fullName),
    "",
    launchPhase
      ? "Thank you for joining Player Pool this early. Your coach account is approved, and we are grateful you are helping us get this off the ground during our launch."
      : "Thank you for joining Player Pool. Your coach account is approved, and we are grateful to have you.",
    "",
    "Player Pool is a pool of travel baseball players from Indiana, Illinois, and Ohio. Their parents listed them because they are looking for a team or for sub weekends. You can search by age, position, skill level, and area, and reach families through Player Pool's message relay, so nobody's email or phone number is shared.",
    "",
    ...(input.founding
      ? ["As one of our first " + FOUNDING_COACH_LIMIT + " coaches, you have a Founding Coach badge.", ""]
      : []),
    "Post your first open spot:",
    input.postLink,
    "",
    "Search players:",
    input.searchLink,
    "",
    "Coach Needs Board: that spot is listed here, and the parents of matching players get alerted.",
    input.boardLink,
    "",
    launchPhase
      ? "We are still in our launch phase, so the pool is growing and new players are being added. Feedback is welcome, and you can send it here:"
      : "The pool keeps growing as new families join. Feedback is welcome, and you can send it here:",
    input.contactLink,
    "",
    `You will also get an email when a new player within about ${NEARBY_MILES} miles matches an open Need you posted. Change that any time in your coach profile:`,
    input.settingsLink,
    "Or stop those emails with one click:",
    input.unsubscribeUrl,
    "",
    ...(input.inviteLine ? [input.inviteLine, ""] : []),
    "Thank you again for being part of this from the start.",
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: COACH_WELCOME_SUBJECT, text };
}

export type WelcomeOutcome = "sent" | "not_configured" | "failed" | "no_email" | "skipped" | "no_db";

/** While any free launch spot remains, the welcome email uses its launch-phase wording. */
async function launchPhaseActive(): Promise<boolean> {
  try {
    return (await freeSeasonSpotsRemaining()) > 0;
  } catch {
    return true;
  }
}

/**
 * Send the welcome email once, when a coach is approved. coaches.welcome_emailed_at is claimed first,
 * so a second approval (for example after a suspension) never sends again. If the send does not
 * succeed the claim is released, including when an error is thrown after the claim, so a later try
 * (the daily catch-up cron below or the admin button) can send it. Never throws.
 */
export async function sendCoachWelcomeOnceDetailed(coachId: string): Promise<WelcomeOutcome> {
  const db = getDb();
  if (!db) return "no_db";
  let claimed = false;
  let outcome: WelcomeOutcome = "failed";
  try {
    const [row] = await db
      .update(coaches)
      .set({ welcomeEmailedAt: new Date() })
      .where(and(eq(coaches.userId, coachId), eq(coaches.status, "approved"), isNull(coaches.welcomeEmailedAt)))
      .returning({
        fullName: coaches.fullName,
        token: coaches.alertToken,
        founding: coaches.foundingCoach,
        inviteCode: coaches.inviteCode,
      });
    if (!row) return "skipped";
    claimed = true;
    const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, coachId)).limit(1);
    const origin = siteOrigin();
    const searchLink = absoluteUrl("/coach/search", origin);
    const postLink = absoluteUrl("/board/new", origin);
    const boardLink = absoluteUrl("/board", origin);
    const contactLink = absoluteUrl("/contact", origin);
    const settingsLink = absoluteUrl("/coach/profile", origin);
    const unsubscribeUrl = absoluteUrl(unsubscribePath(row.token), origin);
    if (!user?.email) {
      outcome = "no_email";
    } else if (!searchLink || !postLink || !boardLink || !contactLink || !settingsLink || !unsubscribeUrl) {
      outcome = "failed";
    } else {
      const inviteLink =
        coachReferralsEnabled() && row.inviteCode ? absoluteUrl(invitePath(row.inviteCode), origin) : null;
      const copy = coachWelcomeCopy({
        fullName: row.fullName,
        searchLink,
        postLink,
        boardLink,
        contactLink,
        settingsLink,
        unsubscribeUrl,
        founding: row.founding,
        launchPhase: await launchPhaseActive(),
        inviteLine: inviteLink ? welcomeInviteLine(inviteLink) : undefined,
      });
      const sent = await sendCoachEmailOutcome(user.email, copy, unsubscribeUrl);
      outcome = sent === "suppressed" ? "failed" : sent;
    }
  } catch (error) {
    console.error("Could not send the coach welcome email", error instanceof Error ? error.name : "");
    outcome = "failed";
  }
  if (claimed && outcome !== "sent") {
    try {
      await db.update(coaches).set({ welcomeEmailedAt: null }).where(eq(coaches.userId, coachId));
    } catch (error) {
      console.error("Could not release the coach welcome claim", error instanceof Error ? error.name : "");
    }
  }
  return outcome;
}

export async function sendCoachWelcomeOnce(coachId: string): Promise<boolean> {
  return (await sendCoachWelcomeOnceDetailed(coachId)) === "sent";
}

/** Welcome emails sent per run of the catch-up. */
export const WELCOME_BATCH = 50;

export type WelcomeRunCounts = {
  attempted: number;
  sent: number;
  failed: number;
  /** Of the failures, how many were because RESEND_API_KEY or NOTIFY_FROM_EMAIL is missing. */
  notConfigured: number;
  /** Of the failures, how many coaches have no email address on file. */
  noEmail: number;
};

export type WelcomeDiagnostics = {
  dbConfigured: boolean;
  /** Coach rows by status, for example { pending: 0, approved: 3 }. */
  coachesByStatus: Record<string, number>;
  approvedWelcomed: number;
  approvedNotWelcomed: number;
  resendApiKeySet: boolean;
  notifyFromEmailSet: boolean;
  emailConfigured: boolean;
};

/** Counts only (no names or emails) to see why the catch-up did or did not send. */
export async function coachWelcomeDiagnostics(): Promise<WelcomeDiagnostics> {
  const base: WelcomeDiagnostics = {
    dbConfigured: false,
    coachesByStatus: {},
    approvedWelcomed: 0,
    approvedNotWelcomed: 0,
    resendApiKeySet: Boolean(process.env["RESEND_API_KEY"]?.trim()),
    notifyFromEmailSet: Boolean(process.env["NOTIFY_FROM_EMAIL"]?.trim()),
    emailConfigured: coachEmailConfigured(),
  };
  const db = getDb();
  if (!db) return base;
  try {
    // Only status and the welcome timestamp are read; counted in memory. No names or emails.
    const rows = await db
      .select({ status: coaches.status, welcomeEmailedAt: coaches.welcomeEmailedAt })
      .from(coaches);
    base.dbConfigured = true;
    for (const row of rows) {
      base.coachesByStatus[row.status] = (base.coachesByStatus[row.status] ?? 0) + 1;
      if (row.status === "approved") {
        if (row.welcomeEmailedAt) base.approvedWelcomed += 1;
        else base.approvedNotWelcomed += 1;
      }
    }
  } catch (error) {
    console.error("Could not read coach welcome diagnostics", error instanceof Error ? error.name : "");
  }
  return base;
}

/**
 * Catch-up: send the welcome to approved coaches who have not had it yet. This is how coaches who were
 * approved before the welcome email existed get it once, and it retries any send that failed.
 * Suspended and denied coaches are skipped. Counts only, no addresses.
 */
export async function sendPendingCoachWelcomes(): Promise<WelcomeRunCounts> {
  const counts: WelcomeRunCounts = { attempted: 0, sent: 0, failed: 0, notConfigured: 0, noEmail: 0 };
  const db = getDb();
  if (!db) return counts;
  const due = await db
    .select({ id: coaches.userId })
    .from(coaches)
    .where(and(eq(coaches.status, "approved"), isNull(coaches.welcomeEmailedAt)))
    .orderBy(asc(coaches.createdAt))
    .limit(WELCOME_BATCH);
  counts.attempted = due.length;
  for (const coach of due) {
    const outcome = await sendCoachWelcomeOnceDetailed(coach.id);
    if (outcome === "sent") counts.sent += 1;
    else {
      counts.failed += 1;
      if (outcome === "not_configured") counts.notConfigured += 1;
      if (outcome === "no_email") counts.noEmail += 1;
    }
  }
  return counts;
}

/**
 * Admin "Resend welcome" for one approved coach: clears that coach's welcome_emailed_at and sends
 * again. Returns the outcome.
 */
export async function resendCoachWelcome(coachId: string): Promise<WelcomeOutcome> {
  const db = getDb();
  if (!db) return "no_db";
  const cleared = await db
    .update(coaches)
    .set({ welcomeEmailedAt: null })
    .where(and(eq(coaches.userId, coachId), eq(coaches.status, "approved")))
    .returning({ id: coaches.userId });
  if (cleared.length === 0) return "skipped";
  return sendCoachWelcomeOnceDetailed(coachId);
}
