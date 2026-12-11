import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const script = readFileSync(path.join(process.cwd(), "scripts/apply-release-migrations.mjs"), "utf8");

test("production release migrations apply 0020 and record it after 0019", () => {
  const referral = script.indexOf('recordJournal("0019_coach_referrals")');
  const emailCase = script.indexOf("drizzle/0020_need_reminder_email_case.sql");
  const recorded = script.indexOf('recordJournal("0020_need_reminder_email_case")');
  assert.ok(referral > 0);
  assert.ok(emailCase > referral);
  assert.ok(recorded > emailCase);
  assert.match(script, /Release migrations through 0020 are applied/);
  assert.doesNotMatch(script, /through 0019 are applied/);
});
