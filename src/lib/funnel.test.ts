import assert from "node:assert/strict";
import test from "node:test";
import {
  JANUARY_ADS_GATE,
  FUNNEL_JUDGING_FLOOR,
  formatCompletionRate,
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
