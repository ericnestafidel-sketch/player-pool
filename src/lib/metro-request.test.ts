import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  METRO_CONFIRMATION,
  METRO_INTRO,
  METRO_THRESHOLD_COPY,
  aggregateMetroCounts,
  metroRequestAdminCsv,
  metroRequestIsValid,
  normalizeEmail,
  normalizeMetro,
  normalizeMetroRequest,
  publicMetroCounts,
  publicMetroCountsHavePii,
  rememberMetroRequest,
  safeMetroReturnPath,
} from "@/lib/metro-request";

test("metro request copy stays exact and never promises a date", () => {
  assert.equal(
    METRO_INTRO,
    "Outside IN/IL/OH? Request your metro. This does not create an account. Player Pool is already open in Indiana, Illinois, and Ohio.",
  );
  assert.equal(METRO_THRESHOLD_COPY, "A metro opens at 25 coach requests or 50 parent requests.");
  assert.equal(
    METRO_CONFIRMATION,
    "You're on the list. This did not create an account. We'll email you when your metro opens. We do not promise a date.",
  );
  for (const text of [METRO_INTRO, METRO_THRESHOLD_COPY, METRO_CONFIRMATION]) {
    assert.doesNotMatch(text, /\b(january|february|march|april|may|june|july|august|september|october|november|december|202[0-9]|soon on)\b/i);
  }
});

test("validation accepts email, city plus state, and coach or parent only", () => {
  assert.equal(
    metroRequestIsValid({ email: "Coach@Example.com", metro: "nashville, tn", role: "coach" }),
    true,
  );
  assert.equal(metroRequestIsValid({ email: "not-an-email", metro: "Nashville, TN", role: "parent" }), false);
  assert.equal(metroRequestIsValid({ email: "pat@example.com", metro: "Nashville", role: "parent" }), false);
  assert.equal(metroRequestIsValid({ email: "pat@example.com", metro: "Nashville, TN", role: "admin" }), false);
  assert.equal(metroRequestIsValid({ email: "pat@example.com", metro: "Nashville, ZZ", role: "parent" }), false);
});

test("normalization lowercases email and canonicalizes city plus state", () => {
  assert.equal(normalizeEmail("  Pat@Example.COM "), "pat@example.com");
  assert.deepEqual(normalizeMetro("  nashville, tennessee "), {
    city: "Nashville",
    state: "TN",
    metro: "Nashville, TN",
    metroKey: "nashville|TN",
  });
  assert.deepEqual(normalizeMetro("ST. LOUIS MO"), {
    city: "St. Louis",
    state: "MO",
    metro: "St. Louis, MO",
    metroKey: "st. louis|MO",
  });
  assert.equal(normalizeMetro("Nashville") , null);
  const row = normalizeMetroRequest({
    email: "Pat@Example.com",
    metro: "Kansas City, Missouri",
    role: "Parent",
  });
  assert.deepEqual(row, {
    email: "pat@example.com",
    metro: "Kansas City, MO",
    metroKey: "kansas city|MO",
    role: "parent",
  });
});

test("the same email and metro is stored once and does not double-count", () => {
  const first = normalizeMetroRequest({ email: "pat@example.com", metro: "Nashville, TN", role: "coach" });
  const again = normalizeMetroRequest({ email: "PAT@example.com", metro: "nashville tennessee", role: "parent" });
  const otherMetro = normalizeMetroRequest({ email: "pat@example.com", metro: "Louisville, KY", role: "coach" });
  assert.ok(first && again && otherMetro);
  const once = rememberMetroRequest([], first);
  assert.equal(once.inserted, true);
  const twice = rememberMetroRequest(once.rows, again);
  assert.equal(twice.inserted, false);
  assert.equal(twice.rows.length, 1);
  assert.equal(twice.rows[0]?.role, "coach");
  const extra = rememberMetroRequest(twice.rows, otherMetro);
  assert.equal(extra.inserted, true);
  assert.equal(extra.rows.length, 2);
  const counts = publicMetroCounts(twice.rows);
  assert.deepEqual(counts, [{ metro: "Nashville, TN", coaches: 1, parents: 0 }]);
});

test("public top metro counts expose metro name and coach/parent counts only", () => {
  const rows = [
    { email: "a@example.com", metro: "Nashville, TN", metroKey: "nashville|TN", role: "coach" as const },
    { email: "b@example.com", metro: "Nashville, TN", metroKey: "nashville|TN", role: "parent" as const },
    { email: "c@example.com", metro: "Nashville, TN", metroKey: "nashville|TN", role: "parent" as const },
    { email: "d@example.com", metro: "Louisville, KY", metroKey: "louisville|KY", role: "coach" as const },
  ];
  const counts = publicMetroCounts(rows);
  assert.deepEqual(counts, [
    { metro: "Nashville, TN", coaches: 1, parents: 2 },
    { metro: "Louisville, KY", coaches: 1, parents: 0 },
  ]);
  assert.equal(publicMetroCountsHavePii(counts), false);
  const blob = JSON.stringify(counts);
  assert.doesNotMatch(blob, /@/);
  assert.doesNotMatch(blob, /a@example.com|email|phone/i);
  assert.equal(publicMetroCountsHavePii([{ metro: "Nashville, TN", coaches: 1, parents: 0, email: "a@example.com" } as never]), true);
});

test("in-state and misrouted rows stay out of public counts and thresholds", () => {
  const rows = [
    { metro: "Evansville, IN", metroKey: "evansville|IN", role: "coach" as const, misrouted: true },
    { metro: "Nashville, TN", metroKey: "nashville|TN", role: "coach" as const, misrouted: false },
  ];
  assert.deepEqual(publicMetroCounts(rows), [{ metro: "Nashville, TN", coaches: 1, parents: 0 }]);
  assert.equal(aggregateMetroCounts(rows).some((row) => row.metro === "Evansville, IN"), false);
});

test("admin aggregation tracks progress toward 25 coach or 50 parent requests", () => {
  const coaches = Array.from({ length: 25 }, (_, index) => ({
    metro: "Nashville, TN",
    metroKey: "nashville|TN",
    role: "coach" as const,
    email: `coach${index}@example.com`,
  }));
  const parents = Array.from({ length: 10 }, (_, index) => ({
    metro: "Nashville, TN",
    metroKey: "nashville|TN",
    role: "parent" as const,
    email: `parent${index}@example.com`,
  }));
  const [row] = aggregateMetroCounts([...coaches, ...parents]);
  assert.equal(row?.coaches, 25);
  assert.equal(row?.parents, 10);
  assert.equal(row?.opened, true);
  assert.equal(row?.coachThreshold, 25);
  assert.equal(row?.parentThreshold, 50);
  const short = aggregateMetroCounts(parents)[0];
  assert.equal(short?.opened, false);
});

test("admin CSV includes waitlist emails and campaign tags", () => {
  const csv = metroRequestAdminCsv([
    {
      email: "pat@example.com",
      metro: "Nashville, TN",
      metroKey: "nashville|TN",
      role: "coach",
      createdAt: new Date("2026-12-26T12:00:00.000Z"),
      utmSource: "fb",
      utmMedium: "paid",
      utmCampaign: "launch",
      utmContent: "metro",
      utmTerm: "nashville",
      landingPage: "/request-metro",
      firstTouchAt: new Date("2026-12-26T11:00:00.000Z"),
      misrouted: false,
    },
  ]);
  assert.match(csv, /^email,metro,role,created_at,utm_source/);
  assert.match(csv, /pat@example.com,"Nashville, TN",coach/);
  assert.match(csv, /fb,paid,launch,metro,nashville,\/request-metro/);
});

test("return paths stay on this site and the store dedupes in SQL", () => {
  assert.equal(safeMetroReturnPath("/board"), "/board");
  assert.equal(safeMetroReturnPath("/coaches"), "/coaches");
  assert.equal(safeMetroReturnPath("https://evil.example"), "/request-metro");
  assert.equal(safeMetroReturnPath("//evil.example"), "/request-metro");
  const action = readFileSync(path.join(process.cwd(), "src/app/request-metro-actions.ts"), "utf8");
  assert.ok(action.indexOf("if (!getDb())") < action.indexOf("await consumeRateLimits"));
  const exportRoute = readFileSync(
    path.join(process.cwd(), "src/app/(private)/admin/metros/export/route.ts"),
    "utf8",
  );
  assert.match(exportRoute, /clerkSaysAdmin/);
  assert.match(exportRoute, /text\/csv/);
  const adminPage = readFileSync(path.join(process.cwd(), "src/app/(private)/admin/metros/page.tsx"), "utf8");
  assert.match(adminPage, /coachThreshold/);
  assert.match(adminPage, /parentThreshold/);
  assert.match(adminPage, /row\.email/);
  assert.match(adminPage, /Misrouted/);
  const store = readFileSync(path.join(process.cwd(), "src/lib/metro-request-store.ts"), "utf8");
  assert.match(store, /onConflictDoNothing/);
  assert.match(store, /metroRequests\.email, metroRequests\.metroKey/);
  const sql = readFileSync(path.join(process.cwd(), "drizzle/0031_metro_requests.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "metro_requests"/);
  assert.match(sql, /metro_requests_email_metro_unique/);
  assert.doesNotMatch(sql, /DROP TABLE/);
});
