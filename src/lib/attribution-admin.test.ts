import assert from "node:assert/strict";
import test from "node:test";
import {
  attributionCsv,
  attributionCsvHasPersonalData,
  attributionSummary,
  filterAttributionRows,
  type AttributionRecord,
} from "@/lib/attribution-admin";

const NOW = new Date("2026-12-22T18:00:00.000Z");

function row(partial: Partial<AttributionRecord>): AttributionRecord {
  return {
    kind: "player",
    createdAt: NOW,
    utmSource: "fb",
    utmMedium: "ads",
    utmCampaign: "jan2",
    utmContent: "parent-fill-in",
    utmTerm: "indy",
    landingPage: "/board",
    firstTouchAt: NOW,
    ageGroup: "12U",
    state: "IN",
    county: "Hamilton",
    adminTest: false,
    deleted: false,
    testName: false,
    ...partial,
  };
}

test("admin attribution counts completed players and coaches by content and term", () => {
  const rows = [
    row({}),
    row({ utmTerm: "chicago", utmContent: "privacy-player-number" }),
    row({ kind: "coach", utmContent: "coach-short-one", utmTerm: "cincy", ageGroup: null }),
    row({ adminTest: true, utmContent: "parent-fill-in" }),
    row({ deleted: true }),
    row({ kind: "coach", testName: true, utmContent: "coach-short-one" }),
  ];
  const summary = attributionSummary(rows);
  assert.equal(summary.players, 2);
  assert.equal(summary.coaches, 1);
  assert.equal(summary.byContent.find((item) => item.key === "parent-fill-in")?.players, 1);
  assert.equal(summary.byTerm.find((item) => item.key === "indy")?.total, 1);
  assert.equal(summary.byContent.find((item) => item.key === "coach-short-one")?.coaches, 1);
});

test("filters and CSV export keep campaign tags and omit TEST rows and personal data", () => {
  const rows = [
    row({}),
    row({ utmContent: "coach-short-one", utmTerm: "cincy", kind: "coach", ageGroup: null }),
    row({ adminTest: true }),
  ];
  const filtered = filterAttributionRows(rows, { utm_content: "parent-fill-in", utm_term: "indy" });
  assert.equal(filtered.length, 1);
  const csv = attributionCsv(filtered);
  assert.match(csv, /utm_content/);
  assert.match(csv, /parent-fill-in/);
  assert.match(csv, /indy/);
  assert.doesNotMatch(csv, /coach-short-one/);
  assert.equal(attributionCsvHasPersonalData(csv), false);
  assert.equal(attributionCsvHasPersonalData("email,parent@example.com"), true);
});
