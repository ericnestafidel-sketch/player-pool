import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  JANUARY_ADS_GATE,
  FUNNEL_DEDUPE_LIVE_ON,
  FUNNEL_DEDUPE_NOTE,
  FUNNEL_JUDGING_FLOOR,
  formatCompletionRate,
  funnelEventKeepsStep,
  isFunnelSessionKey,
  isTestProfileName,
  summarizeFunnel,
  type FunnelEventRow,
} from "@/lib/funnel";

function row(partial: Partial<FunnelEventRow> & Pick<FunnelEventRow, "sessionKey" | "audience" | "event">): FunnelEventRow {
  return { step: "", isTest: false, ...partial };
}

test("completion rate is listing visible over parent starts, and first search over coach starts", () => {
  const summary = summarizeFunnel([
    row({ sessionKey: "a", audience: "parent", event: "start" }),
    row({ sessionKey: "a", audience: "parent", event: "account_created" }),
    row({ sessionKey: "a", audience: "parent", event: "listing_visible" }),
    row({ sessionKey: "b", audience: "parent", event: "start" }),
    row({ sessionKey: "b", audience: "parent", event: "dropoff", step: "listing" }),
    row({ sessionKey: "c", audience: "coach", event: "start" }),
    row({ sessionKey: "c", audience: "coach", event: "account_created" }),
    row({ sessionKey: "c", audience: "coach", event: "coach_approved" }),
    row({ sessionKey: "c", audience: "coach", event: "first_search" }),
    row({ sessionKey: "d", audience: "coach", event: "start" }),
    row({ sessionKey: "d", audience: "coach", event: "dropoff", step: "application" }),
  ]);
  assert.equal(summary.parent.starts, 2);
  assert.equal(summary.parent.accountCreated, 1);
  assert.equal(summary.parent.listingVisible, 1);
  assert.equal(summary.parent.completionRate, 0.5);
  assert.equal(formatCompletionRate(summary.parent.completionRate), "50%");
  assert.deepEqual(summary.parent.dropoff, [{ step: "listing", sessions: 1 }]);
  assert.equal(summary.coach.starts, 2);
  assert.equal(summary.coach.coachApproved, 1);
  assert.equal(summary.coach.firstSearch, 1);
  assert.equal(summary.coach.completionRate, 0.5);
  assert.deepEqual(summary.coach.dropoff, [{ step: "application", sessions: 1 }]);
});

test("TEST sessions are left out of every total", () => {
  const summary = summarizeFunnel([
    row({ sessionKey: "real", audience: "parent", event: "start" }),
    row({ sessionKey: "real", audience: "parent", event: "listing_visible" }),
    row({ sessionKey: "test", audience: "parent", event: "start", isTest: true }),
    row({ sessionKey: "test", audience: "parent", event: "listing_visible", isTest: false }),
  ]);
  assert.equal(summary.parent.starts, 1);
  assert.equal(summary.parent.listingVisible, 1);
  assert.equal(summary.parent.completionRate, 1);
  assert.equal(isTestProfileName("TEST Coach"), true);
  assert.equal(isTestProfileName("test team"), true);
  assert.equal(isTestProfileName("Contest Select"), false);
  assert.equal(isFunnelSessionKey("not-a-uuid"), false);
});

test("judging floor and January ads gate are notes with fixed numbers", () => {
  assert.equal(FUNNEL_JUDGING_FLOOR.starts, 50);
  assert.equal(FUNNEL_JUDGING_FLOOR.windowDays, 14);
  assert.match(FUNNEL_JUDGING_FLOOR.note, /does not block/);
  assert.equal(JANUARY_ADS_GATE.budgetUsd, 300);
  assert.match(JANUARY_ADS_GATE.note, /50 or more starts/);
  assert.equal(formatCompletionRate(null), "No starts yet");
});

test("completion rate equals the displayed counts, including 13 first searches over 73 coach starts", () => {
  const rows: FunnelEventRow[] = [];
  for (let i = 0; i < 73; i += 1) {
    rows.push(row({ sessionKey: `coach-${i}`, audience: "coach", event: "start" }));
  }
  for (let i = 0; i < 13; i += 1) {
    rows.push(row({ sessionKey: `coach-${i}`, audience: "coach", event: "first_search" }));
  }
  const summary = summarizeFunnel(rows);
  assert.equal(summary.coach.starts, 73);
  assert.equal(summary.coach.firstSearch, 13);
  assert.equal(summary.coach.completionRate, 13 / 73);
  assert.equal(formatCompletionRate(summary.coach.completionRate), "17.8%");

  rows.push(row({ sessionKey: "coach-orphan", audience: "coach", event: "first_search" }));
  const withOrphan = summarizeFunnel(rows);
  assert.equal(withOrphan.coach.firstSearch, 14);
  assert.equal(withOrphan.coach.completionRate, 14 / 73);
});

test("parent draft_start counts unique sessions and conversion uses those displayed counts", () => {
  const summary = summarizeFunnel([
    row({ sessionKey: "a", audience: "parent", event: "start" }),
    row({ sessionKey: "a", audience: "parent", event: "draft_start" }),
    row({ sessionKey: "a", audience: "parent", event: "screen1_complete", step: "screen1" }),
    row({ sessionKey: "a", audience: "parent", event: "preview_view", step: "preview" }),
    row({ sessionKey: "b", audience: "parent", event: "draft_start" }),
  ]);
  assert.equal(summary.parent.starts, 2);
  assert.equal(summary.parent.steps[0]?.sessions, 2);
  assert.equal(summary.parent.steps[1]?.sessions, 1);
  assert.equal(summary.parent.steps[1]?.conversionFromPrevious, 0.5);
  assert.equal(summary.parent.steps[2]?.sessions, 1);
  assert.equal(summary.parent.steps[2]?.conversionFromPrevious, 1);
});

test("once-per-session events ignore step, and the admin page notes the January 2 dedupe date", () => {
  assert.equal(funnelEventKeepsStep("draft_start"), false);
  assert.equal(funnelEventKeepsStep("start"), false);
  assert.equal(funnelEventKeepsStep("coach_apply_view"), false);
  assert.equal(funnelEventKeepsStep("dropoff"), true);
  assert.equal(funnelEventKeepsStep("request_metro_submit"), true);
  assert.equal(FUNNEL_DEDUPE_LIVE_ON, "January 2, 2027");
  assert.match(FUNNEL_DEDUPE_NOTE, /January 2, 2027/);
  assert.match(FUNNEL_DEDUPE_NOTE, /December 31, 2026/);
  const admin = readFileSync(path.join(process.cwd(), "src/app/(private)/admin/funnel/page.tsx"), "utf8");
  const store = readFileSync(path.join(process.cwd(), "src/lib/funnel-store.ts"), "utf8");
  const beacon = readFileSync(path.join(process.cwd(), "src/lib/funnel-beacon-client.ts"), "utf8");
  const apply = readFileSync(path.join(process.cwd(), "src/app/(private)/coach/apply/[[...apply]]/page.tsx"), "utf8");
  const flow = readFileSync(path.join(process.cwd(), "src/components/parent-signup-flow.tsx"), "utf8");
  assert.match(admin, /FUNNEL_DEDUPE_NOTE/);
  assert.match(store, /funnelEventKeepsStep/);
  assert.match(store, /PICKUP_FUNNEL_STEP/);
  assert.match(beacon, /beaconQueue/);
  assert.match(beacon, /sentBeacons/);
  assert.match(apply, /event="start"/);
  assert.match(apply, /event="coach_apply_view"/);
  assert.match(flow, /event="draft_start"/);
  assert.doesNotMatch(flow, /recordFunnelEvent/);
});
