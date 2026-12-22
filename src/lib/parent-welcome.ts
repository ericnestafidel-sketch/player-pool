import { and, asc, eq, exists, isNull } from "drizzle-orm";
import { parents, players, subscriptions, users } from "@/db/schema";
import { getDb } from "@/db";
import { NEARBY_MILES } from "@/lib/county-distance";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { coachEmailConfigured, sendCoachEmailOutcome } from "@/lib/new-player-alert";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";
import { welcomeGreeting } from "@/lib/coach-welcome";

export const PARENT_WELCOME_SUBJECT = "Welcome to Player Pool";

/**
 * Welcome email for a parent, sent once after their first (non-test) player profile is created.
 * No player data, no counts, no affiliations. Signed by the team. This one-time account email
 * has no unsubscribe link. Need-match emails have their own.
 */
export function parentWelcomeCopy(input: {
  displayName: string;
  parentLink: string;
  contactLink: string;
  /** True while free launch spots remain. False drops the launch wording. */
  launchPhase: boolean;
  /** True only when this parent's own player has the free first-season (FIRST100) grant. */
  freeSeasonGranted: boolean;
}): { subject: string; text: string } {
  const thanks = input.launchPhase
    ? "Thank you for listing your player on Player Pool, and for joining us during our launch."
    : "Thank you for listing your player on Player Pool.";
  const freeSeason = !input.launchPhase
    ? []
    : [
        input.freeSeasonGranted
          ? "Your player's Spring 2027 season listing is free through May 31, 2027."
          : "The first players to join get their Spring 2027 season listing free through May 31, 2027.",
        "",
      ];
  const text = [
    welcomeGreeting(input.displayName),
    "",
    thanks,
    "",
    "Your player's profile is visible only to coaches who are logged in and whom we approve by hand.",
    "",
    "We show county and state only. We never show your email, phone, or address. Coaches can reach you only through Player Pool's message relay. You choose whether to reply, and you can block a coach.",
    "",
    `You'll get an email when a coach messages you, and when a Needs Board spot within about ${NEARBY_MILES} miles matches your player.`,
    "",
    "Please keep your player's availability up to date. You can pause or delete the profile any time from your Parent page:",
    input.parentLink,
    "",
    "If anything feels off, please tell us:",
    input.contactLink,
    "",
    ...freeSeason,
    "Thank you again for trusting us with your player.",
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: PARENT_WELCOME_SUBJECT, text };
}

export type ParentWelcomeOutcome = "sent" | "not_configured" | "failed" | "no_email" | "skipped" | "no_db";

async function launchPhaseActive(): Promise<boolean> {
  try {
    return (await freeSeasonSpotsRemaining()) > 0;
  } catch {
    return true;
  }
}

/**
 * Send the parent welcome once. parents.welcome_emailed_at is claimed first, so it never sends twice.
 * Only parents with at least one non-test, not-deleted player qualify. If the send does not succeed
 * the claim is released, including when an error is thrown after the claim. Never throws.
 */
export async function sendParentWelcomeOnce(parentId: string): Promise<ParentWelcomeOutcome> {
  try {
    const db = getDb();
    if (!db) return "no_db";
    let claimed = false;
    let outcome: ParentWelcomeOutcome = "failed";
    try {
      const hasRealPlayer = exists(
        db
          .select({ id: players.id })
          .from(players)
          .where(
            and(eq(players.parentId, parents.userId), eq(players.adminTest, false), isNull(players.deletedAt)),
          ),
      );
      const [row] = await db
        .update(parents)
        .set({ welcomeEmailedAt: new Date() })
        .where(and(eq(parents.userId, parentId), isNull(parents.welcomeEmailedAt), hasRealPlayer))
        .returning({ displayName: parents.displayName });
      if (!row) return "skipped";
      claimed = true;
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, parentId)).limit(1);
      const origin = siteOrigin();
      const parentLink = absoluteUrl("/parent", origin);
      const contactLink = absoluteUrl("/contact", origin);
      if (!user?.email) {
        outcome = "no_email";
      } else if (!parentLink || !contactLink) {
        outcome = "failed";
      } else {
        const launchPhase = await launchPhaseActive();
        let freeSeasonGranted = false;
        if (launchPhase) {
          const grants = await db
            .select({ id: subscriptions.id })
            .from(subscriptions)
            .innerJoin(players, eq(players.id, subscriptions.playerId))
            .where(
              and(
                eq(subscriptions.parentId, parentId),
                eq(subscriptions.promoFreeSeason, true),
                eq(players.adminTest, false),
              ),
            )
            .limit(1);
          freeSeasonGranted = grants.length > 0;
        }
        const copy = parentWelcomeCopy({
          displayName: row.displayName,
          parentLink,
          contactLink,
          launchPhase,
          freeSeasonGranted,
        });
        const sent = await sendCoachEmailOutcome(user.email, copy);
        outcome = sent === "suppressed" ? "failed" : sent;
      }
    } catch (error) {
      console.error("Could not send the parent welcome email", error instanceof Error ? error.name : "");
      outcome = "failed";
    }
    if (claimed && outcome !== "sent") {
      try {
        await db.update(parents).set({ welcomeEmailedAt: null }).where(eq(parents.userId, parentId));
      } catch (error) {
        console.error("Could not release the parent welcome claim", error instanceof Error ? error.name : "");
      }
    }
    return outcome;
  } catch (error) {
    console.error("Could not send the parent welcome email", error instanceof Error ? error.name : "");
    return "failed";
  }
}

/** Parent welcome emails sent per catch-up run. */
export const PARENT_WELCOME_BATCH = 50;

export type ParentWelcomeRunCounts = {
  attempted: number;
  sent: number;
  failed: number;
  notConfigured: number;
  noEmail: number;
};

export type ParentWelcomeDiagnostics = {
  dbConfigured: boolean;
  /** Parents with at least one non-test, not-deleted player. */
  eligibleParents: number;
  eligibleWelcomed: number;
  eligibleNotWelcomed: number;
  emailConfigured: boolean;
};

/** Catch-up: parents who already have a real player and have not had the welcome yet. Counts only. */
export async function sendPendingParentWelcomes(): Promise<ParentWelcomeRunCounts> {
  const counts: ParentWelcomeRunCounts = { attempted: 0, sent: 0, failed: 0, notConfigured: 0, noEmail: 0 };
  try {
    const db = getDb();
    if (!db) return counts;
    const due = await db
      .selectDistinct({ id: parents.userId, createdAt: users.createdAt })
      .from(parents)
      .innerJoin(users, eq(users.id, parents.userId))
      .innerJoin(players, eq(players.parentId, parents.userId))
      .where(
        and(
          isNull(parents.welcomeEmailedAt),
          eq(players.adminTest, false),
          isNull(players.deletedAt),
        ),
      )
      .orderBy(asc(users.createdAt))
      .limit(PARENT_WELCOME_BATCH);
    counts.attempted = due.length;
    for (const parent of due) {
      const outcome = await sendParentWelcomeOnce(parent.id);
      if (outcome === "sent") counts.sent += 1;
      else {
        counts.failed += 1;
        if (outcome === "not_configured") counts.notConfigured += 1;
        if (outcome === "no_email") counts.noEmail += 1;
      }
    }
  } catch (error) {
    console.error("Could not run the parent welcome catch-up", error instanceof Error ? error.name : "");
  }
  return counts;
}

/** Counts only (no names or emails). */
export async function parentWelcomeDiagnostics(): Promise<ParentWelcomeDiagnostics> {
  const base: ParentWelcomeDiagnostics = {
    dbConfigured: false,
    eligibleParents: 0,
    eligibleWelcomed: 0,
    eligibleNotWelcomed: 0,
    emailConfigured: coachEmailConfigured(),
  };
  try {
    const db = getDb();
    if (!db) return base;
    const rows = await db
      .selectDistinct({ id: parents.userId, welcomeEmailedAt: parents.welcomeEmailedAt })
      .from(parents)
      .innerJoin(players, eq(players.parentId, parents.userId))
      .where(and(eq(players.adminTest, false), isNull(players.deletedAt)));
    base.dbConfigured = true;
    for (const row of rows) {
      base.eligibleParents += 1;
      if (row.welcomeEmailedAt) base.eligibleWelcomed += 1;
      else base.eligibleNotWelcomed += 1;
    }
  } catch (error) {
    console.error("Could not read parent welcome diagnostics", error instanceof Error ? error.name : "");
  }
  return base;
}

/**
 * Once-only rule, mirrored by the SQL claim in sendParentWelcomeOnce: a parent is due the welcome only
 * if they have at least one real (non-test, not deleted) player and have never been marked welcomed.
 */
export function parentWelcomeDue(input: { realPlayerCount: number; welcomeEmailedAt: Date | null }): boolean {
  return input.realPlayerCount > 0 && input.welcomeEmailedAt === null;
}
