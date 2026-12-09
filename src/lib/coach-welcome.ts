import { and, asc, eq, isNull } from "drizzle-orm";
import { coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { NEARBY_MILES } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { sendCoachEmail, unsubscribePath } from "@/lib/new-player-alert";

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
  boardLink: string;
  contactLink: string;
  settingsLink: string;
  unsubscribeUrl: string;
  /** True when this coach holds a Founding Coach badge. */
  founding?: boolean;
}): { subject: string; text: string } {
  const text = [
    welcomeGreeting(input.fullName),
    "",
    "Thank you for joining Player Pool this early. Your coach account is approved, and we are grateful you are helping us get this off the ground during our launch.",
    "",
    "Player Pool is a pool of travel baseball players from Indiana, Illinois, and Ohio. Their parents listed them because they are looking for a team or for sub weekends. You can search by age, position, skill level, and area, and reach families through Player Pool's message relay, so nobody's email or phone number is shared.",
    "",
    ...(input.founding
      ? ["As one of our first " + FOUNDING_COACH_LIMIT + " coaches, you have a Founding Coach badge.", ""]
      : []),
    "Search players:",
    input.searchLink,
    "",
    "Coach Needs Board: post an open roster spot or a weekend sub need, and the parents of matching players get alerted.",
    input.boardLink,
    "",
    "We are still in our launch phase, so the pool is growing and new players are being added. Feedback is welcome, and you can send it here:",
    input.contactLink,
    "",
    `You will also get an email whenever a new player is added within ${NEARBY_MILES} miles of your home base. Change that any time in your coach profile:`,
    input.settingsLink,
    "Or stop those emails with one click:",
    input.unsubscribeUrl,
    "",
    "Thank you again for being part of this from the start.",
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: COACH_WELCOME_SUBJECT, text };
}

/**
 * Send the welcome email once, when a coach is approved. coaches.welcome_emailed_at is claimed first,
 * so a second approval (for example after a suspension) never sends again. If the send fails the
 * claim is released so a later try (the daily catch-up cron below) can send it. Never throws.
 */
export async function sendCoachWelcomeOnce(coachId: string): Promise<boolean> {
  try {
    const db = getDb();
    if (!db) return false;
    const [claimed] = await db
      .update(coaches)
      .set({ welcomeEmailedAt: new Date() })
      .where(and(eq(coaches.userId, coachId), eq(coaches.status, "approved"), isNull(coaches.welcomeEmailedAt)))
      .returning({ fullName: coaches.fullName, token: coaches.alertToken, founding: coaches.foundingCoach });
    if (!claimed) return false;
    const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, coachId)).limit(1);
    const origin = siteOrigin();
    const searchLink = absoluteUrl("/coach/search", origin);
    const boardLink = absoluteUrl("/board", origin);
    const contactLink = absoluteUrl("/contact", origin);
    const settingsLink = absoluteUrl("/coach/profile", origin);
    const unsubscribeUrl = absoluteUrl(unsubscribePath(claimed.token), origin);
    let sent = false;
    if (user?.email && searchLink && boardLink && contactLink && settingsLink && unsubscribeUrl) {
      const copy = coachWelcomeCopy({
        fullName: claimed.fullName,
        searchLink,
        boardLink,
        contactLink,
        settingsLink,
        unsubscribeUrl,
        founding: claimed.founding,
      });
      sent = await sendCoachEmail(user.email, copy, unsubscribeUrl);
    }
    if (!sent) {
      await db.update(coaches).set({ welcomeEmailedAt: null }).where(eq(coaches.userId, coachId));
    }
    return sent;
  } catch (error) {
    console.error("Could not send the coach welcome email", error instanceof Error ? error.name : "");
    return false;
  }
}

/** Welcome emails sent per run of the catch-up cron. */
export const WELCOME_BATCH = 50;

/**
 * Catch-up: send the welcome to approved coaches who have not had it yet. This is how coaches who were
 * approved before the welcome email existed get it once, and it retries any send that failed.
 * Suspended and denied coaches are skipped. Counts only, no addresses.
 */
export async function sendPendingCoachWelcomes(): Promise<{ attempted: number; sent: number; failed: number }> {
  const db = getDb();
  if (!db) return { attempted: 0, sent: 0, failed: 0 };
  const due = await db
    .select({ id: coaches.userId })
    .from(coaches)
    .where(and(eq(coaches.status, "approved"), isNull(coaches.welcomeEmailedAt)))
    .orderBy(asc(coaches.createdAt))
    .limit(WELCOME_BATCH);
  let sent = 0;
  for (const coach of due) {
    if (await sendCoachWelcomeOnce(coach.id)) sent += 1;
  }
  return { attempted: due.length, sent, failed: due.length - sent };
}
