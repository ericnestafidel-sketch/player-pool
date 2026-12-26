import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const REPORT_ID = "d3cd5c97-a421-4f9f-a67e-43813a8ca836";
const COACH_ID = "user_3NuG9GXvjYCDEmLnLQ190hKGSWd";
const PARENT_ID = "user_3NuGAH3YMWN5ipLX6KjrShfDY7z";

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("0030 purge deletes only the named Report-suspend TEST leftovers", () => {
  const sql = read("drizzle/0030_purge_report_suspend_test.sql");
  assert.match(sql, new RegExp(REPORT_ID));
  assert.match(sql, new RegExp(COACH_ID));
  assert.match(sql, new RegExp(PARENT_ID));
  assert.match(sql, /DELETE FROM "reports"/);
  assert.match(sql, /AND "coach_id" = 'user_3NuG9GXvjYCDEmLnLQ190hKGSWd'/);
  assert.match(sql, /AND "reporter_parent_id" = 'user_3NuGAH3YMWN5ipLX6KjrShfDY7z'/);
  assert.match(sql, /DELETE FROM "coach_approval_logs"/);
  assert.match(sql, /DELETE FROM "coaches"/);
  assert.match(sql, /DELETE FROM "parents"/);
  assert.match(sql, /not a blanked deleted account/);
  assert.doesNotMatch(sql, /DELETE FROM "reports"\s*;/);
  assert.doesNotMatch(sql, /DELETE FROM "reports"\s+WHERE\s+"status"/);
  assert.doesNotMatch(sql, /TRUNCATE/i);
  assert.doesNotMatch(sql, /DROP TABLE/i);

  const reportDeletes = sql.match(/DELETE FROM "reports"[\s\S]*?;/g) ?? [];
  assert.equal(reportDeletes.length, 1);
  assert.match(reportDeletes[0] ?? "", new RegExp(`"id" = '${REPORT_ID}'`));

  const coachDeletes = [...sql.matchAll(/DELETE FROM "coaches"[\s\S]*?;/g)].map((match) => match[0]);
  assert.equal(coachDeletes.length, 1);
  assert.match(coachDeletes[0] ?? "", new RegExp(COACH_ID));
  assert.doesNotMatch(coachDeletes[0] ?? "", /WHERE\s+"user_id"\s+IN/i);

  const parentDeletes = [...sql.matchAll(/DELETE FROM "parents"[\s\S]*?;/g)].map((match) => match[0]);
  assert.equal(parentDeletes.length, 1);
  assert.match(parentDeletes[0] ?? "", new RegExp(PARENT_ID));
});

test("production deploy applies the 0030 TEST purge and does not add a general report-delete API", () => {
  const script = read("scripts/apply-release-migrations.mjs");
  const approval = script.indexOf('recordJournal("0029_coach_approval_log")');
  const purge = script.indexOf("drizzle/0030_purge_report_suspend_test.sql");
  const recorded = script.indexOf('recordJournal("0030_purge_report_suspend_test")');
  assert.ok(approval > 0);
  assert.ok(purge > approval);
  assert.ok(recorded > purge);
  assert.match(script, /drizzle\/0031_metro_requests\.sql/);
  assert.match(script, /Release migrations through 0031 are applied/);
  assert.doesNotMatch(script, /through 0030 are applied/);

  const adminApi = read("src/app/api/admin/needs/route.ts");
  assert.doesNotMatch(adminApi, /d3cd5c97-a421-4f9f-a67e-43813a8ca836/);
});

test("privacy, terms, and conduct still keep safety reports for 5 years and are not called lawyer-reviewed", () => {
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  const conduct = read("src/content/legal/conduct.md");
  assert.match(privacy, /Safety reports, suspensions, and related records \| \*\*5 years\*\*/);
  assert.match(privacy, /When a safety report must be kept for 5 years/);
  for (const doc of [privacy, terms, conduct]) {
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
    assert.doesNotMatch(doc, /d3cd5c97-a421-4f9f-a67e-43813a8ca836/);
  }
});
