import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const script = readFileSync(path.join(process.cwd(), "scripts/apply-release-migrations.mjs"), "utf8");

test("production release migrations apply 0023 and record it after 0022", () => {
  const referral = script.indexOf('recordJournal("0019_coach_referrals")');
  const emailCase = script.indexOf("drizzle/0020_need_reminder_email_case.sql");
  const recorded20 = script.indexOf('recordJournal("0020_need_reminder_email_case")');
  const affiliate = script.indexOf("drizzle/0021_affiliate_funnel.sql");
  const recorded21 = script.indexOf('recordJournal("0021_affiliate_funnel")');
  const proof = script.indexOf("drizzle/0022_coach_proof_choices.sql");
  const recorded22 = script.indexOf('recordJournal("0022_coach_proof_choices")');
  const parentNeed = script.indexOf("drizzle/0023_parent_need_alerts.sql");
  const recorded23 = script.indexOf('recordJournal("0023_parent_need_alerts")');
  assert.ok(referral > 0);
  assert.ok(emailCase > referral);
  assert.ok(recorded20 > emailCase);
  assert.ok(affiliate > recorded20);
  assert.ok(recorded21 > affiliate);
  assert.ok(proof > recorded21);
  assert.ok(recorded22 > proof);
  assert.ok(parentNeed > recorded22);
  assert.ok(recorded23 > parentNeed);
  assert.match(script, /Release migrations through 0023 are applied/);
  assert.doesNotMatch(script, /through 0022 are applied/);
});
