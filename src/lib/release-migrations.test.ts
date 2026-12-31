import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const script = readFileSync(path.join(process.cwd(), "scripts/apply-release-migrations.mjs"), "utf8");

test("production release migrations apply 0025 and record it after 0024", () => {
  const referral = script.indexOf('recordJournal("0019_coach_referrals")');
  const emailCase = script.indexOf("drizzle/0020_need_reminder_email_case.sql");
  const recorded20 = script.indexOf('recordJournal("0020_need_reminder_email_case")');
  const affiliate = script.indexOf("drizzle/0021_affiliate_funnel.sql");
  const recorded21 = script.indexOf('recordJournal("0021_affiliate_funnel")');
  const proof = script.indexOf("drizzle/0022_coach_proof_choices.sql");
  const recorded22 = script.indexOf('recordJournal("0022_coach_proof_choices")');
  const parentNeed = script.indexOf("drizzle/0023_parent_need_alerts.sql");
  const recorded23 = script.indexOf('recordJournal("0023_parent_need_alerts")');
  const draftFirst = script.indexOf("drizzle/0024_parent_draft_first.sql");
  const recorded24 = script.indexOf('recordJournal("0024_parent_draft_first")');
  const utm = script.indexOf("drizzle/0025_utm_attribution.sql");
  const recorded25 = script.indexOf('recordJournal("0025_utm_attribution")');
  const fill = script.indexOf("drizzle/0026_need_fill_and_reply_nudge.sql");
  const recorded26 = script.indexOf('recordJournal("0026_need_fill_and_reply_nudge")');
  assert.ok(referral > 0);
  assert.ok(emailCase > referral);
  assert.ok(recorded20 > emailCase);
  assert.ok(affiliate > recorded20);
  assert.ok(recorded21 > affiliate);
  assert.ok(proof > recorded21);
  assert.ok(recorded22 > proof);
  assert.ok(parentNeed > recorded22);
  assert.ok(recorded23 > parentNeed);
  assert.ok(draftFirst > recorded23);
  assert.ok(recorded24 > draftFirst);
  assert.ok(utm > recorded24);
  assert.ok(recorded25 > utm);
  assert.ok(fill > recorded25);
  assert.ok(recorded26 > fill);
  const searchAlerts = script.indexOf("drizzle/0027_coach_search_alerts_email_health.sql");
  const recorded27 = script.indexOf('recordJournal("0027_coach_search_alerts_email_health")');
  const neededBy = script.indexOf("drizzle/0028_need_needed_by_fill_in.sql");
  const recorded28 = script.indexOf('recordJournal("0028_need_needed_by_fill_in")');
  assert.ok(searchAlerts > recorded26);
  assert.ok(recorded27 > searchAlerts);
  assert.ok(neededBy > recorded27);
  assert.ok(recorded28 > neededBy);
  const approvalLog = script.indexOf("drizzle/0029_coach_approval_log.sql");
  const recorded29 = script.indexOf('recordJournal("0029_coach_approval_log")');
  assert.ok(approvalLog > recorded28);
  assert.ok(recorded29 > approvalLog);
  const purge = script.indexOf("drizzle/0030_purge_report_suspend_test.sql");
  const recorded30 = script.indexOf('recordJournal("0030_purge_report_suspend_test")');
  assert.ok(purge > recorded29);
  assert.ok(recorded30 > purge);
  const metro = script.indexOf("drizzle/0031_metro_requests.sql");
  const recorded31 = script.indexOf('recordJournal("0031_metro_requests")');
  assert.ok(metro > recorded30);
  assert.ok(recorded31 > metro);
  const pickup = script.indexOf("drizzle/0032_cooperstown_pickup.sql");
  const recorded32 = script.indexOf('recordJournal("0032_cooperstown_pickup")');
  const misrouted = script.indexOf("drizzle/0033_metro_misrouted.sql");
  const recorded33 = script.indexOf('recordJournal("0033_metro_misrouted")');
  assert.ok(pickup > recorded31);
  assert.ok(recorded32 > pickup);
  assert.ok(misrouted > recorded32);
  assert.ok(recorded33 > misrouted);
  const news = script.indexOf("drizzle/0034_announcement_news.sql");
  const recorded34 = script.indexOf('recordJournal("0034_announcement_news")');
  assert.ok(news > recorded33);
  assert.ok(recorded34 > news);
  assert.match(script, /Release migrations through 0034 are applied/);
  assert.doesNotMatch(script, /through 0031 are applied/);
  assert.doesNotMatch(script, /through 0033 are applied/);
});

test("0034 news preference and announcement log SQL is idempotent", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0034_announcement_news.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "news_emails" boolean DEFAULT true NOT NULL/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "announcement_campaigns"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "announcement_sends"/);
  assert.match(sql, /PRIMARY KEY \("announcement_key", "email"\)/);
  assert.match(sql, /EXCEPTION/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

test("0026 filled-check and reply-nudge SQL is idempotent", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0026_need_fill_and_reply_nudge.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "first_reply_at"/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "nudge_sent_at"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "need_fill_checks"/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS "need_fill_checks_need_idx"/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

test("0027 saved-search alert and email-health SQL is idempotent", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0027_coach_search_alerts_email_health.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "coach_search_alerts"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "email_delivery_events"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "email_suppressions"/);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "email_delivery_events_event_id_unique"/);
  assert.match(sql, /EXCEPTION/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

test("0028 Needed by and fill-in SQL is idempotent", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0028_need_needed_by_fill_in.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "needed_by" date/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "fill_in" boolean DEFAULT false NOT NULL/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

test("0033 metro misrouted SQL is reversible and does not delete rows", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0033_metro_misrouted.sql"), "utf8");
  const down = readFileSync(path.join(process.cwd(), "drizzle/0033_metro_misrouted.down.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "misrouted"/);
  assert.match(sql, /\|IN/);
  assert.match(sql, /\|IL/);
  assert.match(sql, /\|OH/);
  assert.doesNotMatch(sql, /DELETE FROM|DROP TABLE/);
  assert.match(down, /DROP COLUMN IF EXISTS "misrouted"/);
});

test("0031 metro request SQL is idempotent and unique on email plus metro", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0031_metro_requests.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "metro_requests"/);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "metro_requests_email_metro_unique"/);
  assert.match(sql, /EXCEPTION/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

test("0030 TEST purge SQL is idempotent and hard-codes the leftover IDs", () => {
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0030_purge_report_suspend_test.sql"), "utf8");
  assert.match(sql, /d3cd5c97-a421-4f9f-a67e-43813a8ca836/);
  assert.match(sql, /user_3NuG9GXvjYCDEmLnLQ190hKGSWd/);
  assert.match(sql, /user_3NuGAH3YMWN5ipLX6KjrShfDY7z/);
  assert.match(sql, /A second run is a no-op/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});

