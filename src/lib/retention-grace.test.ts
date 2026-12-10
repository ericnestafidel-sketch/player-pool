import assert from "node:assert/strict";
import test from "node:test";
import {
  inactivityNoticeCopy,
  NOTICE_GRACE_DAYS,
  parentRetentionAction,
} from "@/lib/retention";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-10T08:15:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

test("inactive parent with no notice gets the notice first", () => {
  assert.equal(parentRetentionAction({ inactive: true, noticeSentAt: null, now }), "send_notice");
});

test("inactive parent waits while the notice is under 30 days old", () => {
  assert.equal(parentRetentionAction({ inactive: true, noticeSentAt: daysAgo(0), now }), "wait");
  assert.equal(parentRetentionAction({ inactive: true, noticeSentAt: daysAgo(29), now }), "wait");
  assert.equal(
    parentRetentionAction({ inactive: true, noticeSentAt: new Date(now.getTime() - 30 * DAY + 1), now }),
    "wait",
  );
});

test("inactive parent is deleted once the notice is at least 30 days old", () => {
  assert.equal(NOTICE_GRACE_DAYS, 30);
  assert.equal(parentRetentionAction({ inactive: true, noticeSentAt: daysAgo(30), now }), "delete");
  assert.equal(parentRetentionAction({ inactive: true, noticeSentAt: daysAgo(45), now }), "delete");
});

test("activity or an active listing clears a pending notice so a later stretch starts over", () => {
  assert.equal(parentRetentionAction({ inactive: false, noticeSentAt: daysAgo(10), now }), "clear_notice");
  assert.equal(parentRetentionAction({ inactive: false, noticeSentAt: daysAgo(40), now }), "clear_notice");
  assert.equal(parentRetentionAction({ inactive: false, noticeSentAt: null, now }), "none");
});

test("notice email says the account is deleted in 30 days unless they sign in", () => {
  const copy = inactivityNoticeCopy({ parentLink: "https://player-pool.net/parent", support: "help@example.com" });
  assert.match(copy.subject, /30 days unless you sign in/);
  assert.match(copy.text, /will be deleted in 30 days unless you sign in/);
  assert.doesNotMatch(copy.text, /we are now deleting/);
  assert.match(copy.text, /The Player Pool team$/);
});
