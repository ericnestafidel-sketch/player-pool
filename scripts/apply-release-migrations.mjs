/**
 * Apply release migrations 0011 and 0012 safely during the production Vercel build.
 *
 * Why not `drizzle-kit migrate`: drizzle only looks at the newest row in
 * drizzle.__drizzle_migrations. We cannot read the production database from
 * outside Vercel, so we do not know whether that journal exists or is complete.
 * If it were missing, drizzle-kit would re-run 0000 onward and fail on existing
 * tables. This script never touches 0000-0010. Every statement is guarded
 * (IF NOT EXISTS, or a check that the column did not exist before), so running it
 * again is harmless. It then records 0011 and 0012 in drizzle's journal so a later
 * `drizzle-kit migrate` will not re-apply them.
 *
 * Any error exits non-zero, which fails the build and keeps the old deploy live.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] No DATABASE_URL_UNPOOLED or DATABASE_URL is set. Failing the build.");
  process.exit(1);
}
console.log(`[migrate] Using ${process.env.DATABASE_URL_UNPOOLED ? "DATABASE_URL_UNPOOLED" : "DATABASE_URL"}.`);

const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
function journalEntry(tag) {
  const entry = journal.entries.find((item) => item.tag === tag);
  if (!entry) throw new Error(`Journal entry ${tag} not found`);
  const sqlText = readFileSync(`drizzle/${tag}.sql`, "utf8");
  return { when: entry.when, hash: createHash("sha256").update(sqlText).digest("hex") };
}

const pool = new Pool({ connectionString: url });
const client = await pool.connect();

async function columnExists(table, column) {
  const result = await client.query(
    `select 1 from information_schema.columns
     where table_schema = 'public' and table_name = $1 and column_name = $2`,
    [table, column],
  );
  return result.rowCount > 0;
}

async function recordJournal(tag) {
  const { when, hash } = journalEntry(tag);
  await client.query(`create schema if not exists drizzle`);
  await client.query(`create table if not exists drizzle.__drizzle_migrations (
    id serial primary key, hash text not null, created_at bigint)`);
  const existing = await client.query(
    `select 1 from drizzle.__drizzle_migrations where created_at = $1`,
    [when],
  );
  if (existing.rowCount === 0) {
    await client.query(
      `insert into drizzle.__drizzle_migrations ("hash", "created_at") values ($1, $2)`,
      [hash, when],
    );
    console.log(`[migrate] Recorded ${tag} in drizzle.__drizzle_migrations.`);
  } else {
    console.log(`[migrate] ${tag} was already recorded in drizzle.__drizzle_migrations.`);
  }
}

try {
  await client.query("begin");
  // Serialize concurrent builds.
  await client.query("select pg_advisory_xact_lock(52052)");

  // 0011: rate_limits table and block owner flags.
  await client.query(`create table if not exists "rate_limits" (
    "key" text primary key not null,
    "count" integer default 0 not null,
    "window_start" timestamp with time zone default now() not null)`);

  const hadParentFlag = await columnExists("blocks", "blocked_by_parent");
  const hadCoachFlag = await columnExists("blocks", "blocked_by_coach");
  await client.query(
    `alter table "blocks" add column if not exists "blocked_by_parent" boolean default false not null`,
  );
  await client.query(
    `alter table "blocks" add column if not exists "blocked_by_coach" boolean default false not null`,
  );
  if (!hadParentFlag && !hadCoachFlag) {
    // Same backfill as 0011: blocks that existed before the flags are parent-set.
    const result = await client.query(`update "blocks" set "blocked_by_parent" = true`);
    console.log(`[migrate] 0011: marked ${result.rowCount} existing block(s) as set by the parent.`);
  } else {
    console.log("[migrate] 0011: block owner columns already exist; backfill skipped.");
  }

  // 0012: parent signup source columns.
  await client.query(`alter table "parents" add column if not exists "signup_source" text`);
  await client.query(`alter table "parents" add column if not exists "heard_about" text`);

  await recordJournal("0011_block_owner_and_rate_limits");
  await recordJournal("0012_parent_signup_source");

  // 0016: one-time parent welcome email marker. Nullable, no default.
  await client.query(`alter table "parents" add column if not exists "welcome_emailed_at" timestamp with time zone`);
  await recordJournal("0016_parent_welcome_email");

  // 0017: 30-day grace period marker for the 24-month inactive-parent cleanup. Nullable, no default.
  await client.query(`alter table "parents" add column if not exists "retention_notice_sent_at" timestamp with time zone`);
  await recordJournal("0017_parent_retention_notice");

  // 0018: marks a Need an admin posted on the coach's behalf. Nullable, no default.
  await client.query(`alter table "board_posts" add column if not exists "posted_by_admin_at" timestamp with time zone`);
  await recordJournal("0018_board_posted_by_admin");

  // 0019: coach invite codes, immutable attribution, holds, credits, and the audit log.
  const referralSql = readFileSync("drizzle/0019_coach_referrals.sql", "utf8");
  for (const statement of referralSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0019_coach_referrals");

  // 0020: closing-soon reminder marker, then case-insensitive account emails.
  // The file drops and recreates users_email_unique, so a second run is a no-op
  // on already-lowercase addresses and still ends with the same unique index.
  const emailCaseSql = readFileSync("drizzle/0020_need_reminder_email_case.sql", "utf8");
  for (const statement of emailCaseSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0020_need_reminder_email_case");

  // 0021: affiliate attribution, anonymous funnel counts, and signup drafts.
  // Every statement is guarded, so a second run is a no-op.
  const affiliateSql = readFileSync("drizzle/0021_affiliate_funnel.sql", "utf8");
  for (const statement of affiliateSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0021_affiliate_funnel");

  // 0022: optional platform team ID and email-verify flag. Guarded, so a second run is a no-op.
  const proofSql = readFileSync("drizzle/0022_coach_proof_choices.sql", "utf8");
  for (const statement of proofSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0022_coach_proof_choices");

  // 0023: parent Need-match emails, on by default, with a one-click unsubscribe token.
  // Guarded, so a second run is a no-op.
  const parentNeedSql = readFileSync("drizzle/0023_parent_need_alerts.sql", "utf8");
  for (const statement of parentNeedSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0023_parent_need_alerts");

  // 0024: draft-first parent signup. Birth year becomes optional, and looking-for is stored.
  // Guarded, so a second run is a no-op.
  const draftFirstSql = readFileSync("drizzle/0024_parent_draft_first.sql", "utf8");
  for (const statement of draftFirstSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0024_parent_draft_first");

  // 0025: first-touch UTM attribution on player listings and coach records.
  // Guarded, so a second run is a no-op.
  const utmSql = readFileSync("drizzle/0025_utm_attribution.sql", "utf8");
  for (const statement of utmSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0025_utm_attribution");

  // 0026: Need filled-check log and contact reply / nudge timestamps.
  // Guarded, so a second run is a no-op.
  const fillSql = readFileSync("drizzle/0026_need_fill_and_reply_nudge.sql", "utf8");
  for (const statement of fillSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0026_need_fill_and_reply_nudge");

  // 0027: coach saved-search alerts and Resend bounce/complaint logging.
  // Guarded, so a second run is a no-op.
  const searchAlertSql = readFileSync("drizzle/0027_coach_search_alerts_email_health.sql", "utf8");
  for (const statement of searchAlertSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0027_coach_search_alerts_email_health");

  // 0028: optional Needed by date and fill-in / guest weekend flag on coach Needs.
  // Guarded, so a second run is a no-op.
  const neededBySql = readFileSync("drizzle/0028_need_needed_by_fill_in.sql", "utf8");
  for (const statement of neededBySql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0028_need_needed_by_fill_in");

  // 0029: admin-only coach approval log and affiliate agreement records.
  // Guarded, so a second run is a no-op. Backfill uses only data already stored.
  const approvalLogSql = readFileSync("drizzle/0029_coach_approval_log.sql", "utf8");
  for (const statement of approvalLogSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0029_coach_approval_log");

  // 0030: one-time purge of the named Report-suspend TEST leftovers. Hard-coded IDs only.
  // A second run is a no-op. This is not a general safety-report delete.
  const purgeSql = readFileSync("drizzle/0030_purge_report_suspend_test.sql", "utf8");
  for (const statement of purgeSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0030_purge_report_suspend_test");

  // 0031: Request Your Metro waitlist. Unique on email + normalized metro.
  // Guarded, so a second run is a no-op.
  const metroSql = readFileSync("drizzle/0031_metro_requests.sql", "utf8");
  for (const statement of metroSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0031_metro_requests");

  // 0032: Cooperstown Pickup coach flag, player listing tag, and Need spots.
  // Guarded, so a second run is a no-op.
  const pickupSql = readFileSync("drizzle/0032_cooperstown_pickup.sql", "utf8");
  for (const statement of pickupSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0032_cooperstown_pickup");

  // 0033: keep in-state metro rows, mark them misrouted, and leave them out of counts.
  // Guarded ADD COLUMN, so a second run is a no-op. Reverse by dropping the column.
  const misroutedSql = readFileSync("drizzle/0033_metro_misrouted.sql", "utf8");
  for (const statement of misroutedSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0033_metro_misrouted");

  // 0034: Player Pool news preference and announcement send log.
  // Guarded, so a second run is a no-op.
  const newsSql = readFileSync("drizzle/0034_announcement_news.sql", "utf8");
  for (const statement of newsSql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  await recordJournal("0034_announcement_news");

  await client.query("commit");
  console.log("[migrate] Release migrations through 0034 are applied.");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("[migrate] Migration failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
