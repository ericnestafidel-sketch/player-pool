import { and, isNotNull, lte, sql } from "drizzle-orm";
import { subscriptions } from "@/db/schema";
import { getDb } from "@/db";
import { sendNeedExpiryReminders } from "@/lib/need-lifecycle";
import { purgeDeletedPlayers } from "@/lib/player-store";
import { sweepReferrals } from "@/lib/referral";
import { purgeStaleSignupDrafts, sendDueDraftResumeReminders } from "@/lib/draft-store";
import { runRetentionCleanup } from "@/lib/retention";
import { runNeedFillChecks } from "@/lib/need-fill-check";
import { runReplyNudges } from "@/lib/contact-reply";

/**
 * Daily Vercel cron. Soft-deleted profiles older than 30 days are erased here,
 * not when someone happens to open a page. Listings past expires_at are already
 * hidden by search when REQUIRE_PAID_LISTING is on. A season ends the day after
 * its last day: Spring through May 31, Summer through August 31, Fall through October 31.
 * Also runs the 24-month retention cleanup promised in the Privacy Policy (Section 9),
 * and emails a coach once, a few days before each active Need's close date.
 * Also runs the 48-hour Need filled-check and the 24-hour reply nudge. Hobby
 * plans allow two daily crons, so these jobs piggyback here instead of a third schedule.
 * Also sends the one unfinished-listing reminder about an hour after a parent saved an email.
 */
export async function GET(request: Request) {
  const secret = process.env["CRON_SECRET"];
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  await purgeDeletedPlayers();
  const db = getDb();
  if (!db) return Response.json({ expired: 0, purged: true });
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(subscriptions)
    .where(and(isNotNull(subscriptions.paidAt), lte(subscriptions.expiresAt, new Date())));
  // M6: 24-month retention (messages, view log, inactive parent accounts). Counts only in logs.
  const retention = await runRetentionCleanup();
  const referrals = await sweepReferrals();
  const needReminders = await sendNeedExpiryReminders();
  const staleDrafts = await purgeStaleSignupDrafts();
  const fillChecks = await runNeedFillChecks();
  const replyNudges = await runReplyNudges();
  const resumeReminders = await sendDueDraftResumeReminders();
  console.info("Retention cleanup", JSON.stringify(retention));
  console.info("Need expiry reminders", JSON.stringify(needReminders));
  console.info("Need fill checks", JSON.stringify(fillChecks));
  console.info("Reply nudges", JSON.stringify(replyNudges));
  console.info("Draft resume reminders", JSON.stringify(resumeReminders));
  return Response.json({
    expired: Number(row?.total ?? 0),
    purged: true,
    retention,
    referrals,
    needReminders,
    staleDrafts,
    fillChecks,
    replyNudges,
    resumeReminders,
  });
}
