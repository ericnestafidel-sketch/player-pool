import { and, eq, isNull, ne, notExists } from "drizzle-orm";
import { blocks, coaches, players, users } from "@/db/schema";
import { getDb } from "@/db";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS } from "@/lib/coach-options";
import { coachesNearPlayer, findCounty, NEARBY_MILES, type CountyCenter } from "@/lib/county-distance";
import { resendEmailBody } from "@/lib/email-layout";
import { absoluteUrl, siteOrigin } from "@/lib/launch";
import { listingOpenForCoaches } from "@/lib/player-access";
import { consumeRateLimits } from "@/lib/rate-limit";

/** At most this many alert emails per coach per day. Extra ones are dropped, not queued. */
export const PLAYER_ALERT_PER_COACH_DAILY = 10;
/** A parent adding many profiles cannot fan out unlimited email. */
export const PLAYER_ALERT_PER_PARENT_DAILY = 3;
/** Safety cap on recipients for one new player. */
export const PLAYER_ALERT_MAX_RECIPIENTS = 200;

const DAY_MS = 24 * 60 * 60 * 1000;
const AGE_RE = /^\d{1,2}U\+?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const NEW_PLAYER_ALERT_SUBJECT = "A new player joined Player Pool near you";

export type AlertPlayer = {
  id: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
};

function allowed(values: readonly string[], list: readonly string[]): string[] {
  return values.filter((value) => list.includes(value));
}

/**
 * The email says only the age group, positions, skill level, and county/state, plus two links.
 * Position and level text must match the site's fixed lists, the age must look like "12U", and the
 * county name comes from the Census table, so no name, town, email, or phone can get in.
 */
export function newPlayerAlertCopy(input: {
  player: AlertPlayer;
  county: CountyCenter;
  playerLink: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const { player, county } = input;
  const lines = ["A new player just joined Player Pool within about " + NEARBY_MILES + " miles of your home base.", ""];
  if (AGE_RE.test(player.ageGroup)) lines.push(`Age group: ${player.ageGroup}`);
  const positions = allowed(player.positions, BASEBALL_POSITIONS);
  if (positions.length > 0) lines.push(`Position(s): ${positions.join(", ")}`);
  const levels = allowed(player.skillLevels, BASEBALL_LEVELS);
  if (levels.length > 0) lines.push(`Skill level: ${levels.join(", ")}`);
  lines.push(`Area: ${county.name} Co., ${county.state}`);
  lines.push(
    "",
    "Log in to see the profile and message the family through Player Pool:",
    input.playerLink,
    "",
    "You get this because you are an approved coach on Player Pool. To stop these emails, use this link:",
    input.unsubscribeUrl,
    "",
    "The Player Pool team",
  );
  return { subject: NEW_PLAYER_ALERT_SUBJECT, text: lines.join("\n") };
}

export function unsubscribePath(token: string): string {
  return `/unsubscribe/${token}`;
}

export function isAlertToken(value: string): boolean {
  return UUID_RE.test(value);
}

/** True when both Resend settings are present. Booleans only, never the values. */
export function coachEmailConfigured(): boolean {
  return Boolean(process.env["RESEND_API_KEY"]?.trim() && process.env["NOTIFY_FROM_EMAIL"]?.trim());
}

export type CoachEmailOutcome = "sent" | "not_configured" | "failed";

/** Like sendCoachEmail, but says why it did not send. */
export async function sendCoachEmailOutcome(
  to: string,
  copy: { subject: string; text: string },
  unsubscribeUrl?: string,
): Promise<CoachEmailOutcome> {
  const key = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["NOTIFY_FROM_EMAIL"]?.trim();
  if (!key || !from) {
    console.info("Player Pool coach email skipped (RESEND_API_KEY or NOTIFY_FROM_EMAIL is not set).");
    return "not_configured";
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
          from,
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
      console.error("Player Pool coach email failed", response.status);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Player Pool coach email failed", error instanceof Error ? error.name : "");
    return "failed";
  }
}

export async function sendCoachEmail(to: string, copy: { subject: string; text: string }, unsubscribeUrl: string): Promise<boolean> {
  return (await sendCoachEmailOutcome(to, copy, unsubscribeUrl)) === "sent";
}

/**
 * Email each approved, opted-in coach whose home county is within about 25 miles of a newly added
 * player. Call it once, after the profile is saved and only for a new profile. It never throws, so it
 * cannot fail the save. Coaches whose home base cannot be matched to a county are skipped.
 */
export async function notifyCoachesOfNewPlayer(playerId: string): Promise<{ sent: number }> {
  try {
    return await notify(playerId);
  } catch (error) {
    console.error("Could not send new-player alerts", error instanceof Error ? error.name : "");
    return { sent: 0 };
  }
}

async function notify(playerId: string): Promise<{ sent: number }> {
  const db = getDb();
  if (!db || !UUID_RE.test(playerId)) return { sent: 0 };
  const [player] = await db
    .select({
      id: players.id,
      parentId: players.parentId,
      ageGroup: players.ageGroup,
      positions: players.positions,
      skillLevels: players.skillLevels,
      state: players.state,
      county: players.county,
      status: players.status,
      paused: players.paused,
      adminTest: players.adminTest,
      deletedAt: players.deletedAt,
    })
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);
  // Only a profile that coaches can actually see, and one whose family is looking for a team.
  if (!player || player.adminTest || player.status === "not") return { sent: 0 };
  if (!(await listingOpenForCoaches(player))) return { sent: 0 };
  const center = findCounty(player.state, player.county);
  if (!center) return { sent: 0 };
  if (
    !(await consumeRateLimits([
      {
        key: `playeralert:parent:${player.parentId}`,
        limit: PLAYER_ALERT_PER_PARENT_DAILY,
        windowMs: DAY_MS,
      },
    ]))
  ) {
    return { sent: 0 };
  }
  const candidates = await db
    .select({
      coachId: coaches.userId,
      state: coaches.state,
      county: coaches.county,
      token: coaches.alertToken,
      email: users.email,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(
      and(
        eq(coaches.status, "approved"),
        eq(coaches.newPlayerAlerts, true),
        // The coach is not the parent who added this player.
        ne(coaches.userId, player.parentId),
        // A parent who blocked a coach is never shown to them.
        notExists(
          db
            .select({ parentId: blocks.parentId })
            .from(blocks)
            .where(and(eq(blocks.parentId, player.parentId), eq(blocks.coachId, coaches.userId))),
        ),
      ),
    );
  const recipients = coachesNearPlayer(center, candidates).slice(0, PLAYER_ALERT_MAX_RECIPIENTS);
  let sent = 0;
  for (const coach of recipients) {
    if (!coach.email) continue;
    const playerLink = absoluteUrl(`/players/${player.id}`, siteOrigin());
    const unsubscribeUrl = absoluteUrl(unsubscribePath(coach.token), siteOrigin());
    if (!playerLink || !unsubscribeUrl) continue;
    const allowedToday = await consumeRateLimits([
      {
        key: `playeralert:coach:${coach.coachId}`,
        limit: PLAYER_ALERT_PER_COACH_DAILY,
        windowMs: DAY_MS,
      },
    ]);
    if (!allowedToday) continue;
    const copy = newPlayerAlertCopy({ player, county: center, playerLink, unsubscribeUrl });
    if (await sendCoachEmail(coach.email, copy, unsubscribeUrl)) sent += 1;
  }
  return { sent };
}

/** One-click unsubscribe from the emailed link. True when a coach matched the token. */
export async function unsubscribeByToken(token: string): Promise<boolean> {
  const db = getDb();
  if (!db || !isAlertToken(token)) return false;
  const [row] = await db
    .update(coaches)
    .set({ newPlayerAlerts: false })
    .where(eq(coaches.alertToken, token))
    .returning({ id: coaches.userId });
  return Boolean(row);
}

export async function setNewPlayerAlerts(coachId: string, enabled: boolean): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db.update(coaches).set({ newPlayerAlerts: enabled }).where(eq(coaches.userId, coachId));
}
