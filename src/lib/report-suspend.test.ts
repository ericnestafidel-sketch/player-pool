import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { replyNudgeDue, REPLY_NUDGE_AFTER_MS, type ReplyContact } from "@/lib/contact-reply";
import { coachEligibleForNewPlayerAlert } from "@/lib/new-player-alert";
import {
  coachAccessAfterStatus,
  emailReportAutoSuspends,
  listingReportAutoSuspends,
  parentReportSuspendsCoach,
  replyNudgeAllowed,
} from "@/lib/report-suspend";

const root = process.cwd();
const NOW = new Date("2026-12-24T15:00:00.000Z");

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

function contact(overrides: Partial<ReplyContact> = {}): ReplyContact {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    createdAt: new Date(NOW.getTime() - REPLY_NUDGE_AFTER_MS),
    openedBy: "coach",
    firstReplyAt: null,
    nudgeSentAt: null,
    declinedAt: null,
    status: "sent",
    adminTest: false,
    paused: false,
    deletedAt: null,
    needClosed: false,
    coachStatus: "approved",
    ...overrides,
  };
}

test("a parent Report suspends the coach; listing and email reports do not", () => {
  assert.equal(parentReportSuspendsCoach(), true);
  assert.equal(listingReportAutoSuspends(), false);
  assert.equal(emailReportAutoSuspends(), false);
});

test("suspension cuts search, messages, alerts, and player reads", () => {
  assert.deepEqual(coachAccessAfterStatus("approved"), {
    search: true,
    messages: true,
    alerts: true,
    playerRead: true,
  });
  for (const status of ["suspended", "pending", "denied", null]) {
    assert.deepEqual(coachAccessAfterStatus(status), {
      search: false,
      messages: false,
      alerts: false,
      playerRead: false,
    });
  }
  assert.equal(replyNudgeAllowed("approved"), true);
  assert.equal(replyNudgeAllowed("suspended"), false);
  assert.equal(replyNudgeDue(contact({ coachStatus: "suspended" }), NOW), false);
  assert.equal(replyNudgeDue(contact({ coachStatus: "approved" }), NOW), true);
  assert.equal(
    coachEligibleForNewPlayerAlert({
      coachId: "coach-1",
      state: "IN",
      county: "Marion",
      email: "coach@example.com",
      status: "suspended",
      newPlayerAlerts: true,
      blocked: false,
    }, "parent-1"),
    false,
  );
});

test("reportCoach suspends, syncs Clerk, and revokes open sessions", () => {
  const threads = read("src/lib/threads.ts");
  const report = threads.slice(threads.indexOf("export async function reportCoach"));
  const body = report.slice(0, report.indexOf("export async function resolveReport"));
  assert.match(body, /status: "suspended"/);
  assert.match(body, /Suspended after a parent report/);
  assert.match(body, /coachStatus: "suspended"/);
  assert.match(body, /revokeUserSessions\(coachId\)/);
});

test("listing and email reports do not change coach status", () => {
  const board = read("src/lib/board.ts");
  const listing = board.slice(board.indexOf("export async function reportBoardPost"));
  const listingBody = listing.slice(0, listing.indexOf("export async function moderateBoardPost"));
  assert.match(listingBody, /insert\(boardReports\)/);
  assert.doesNotMatch(listingBody, /status: "suspended"/);
  assert.doesNotMatch(listingBody, /revokeUserSessions/);

  const contact = read("src/app/(public)/contact/actions.ts");
  assert.doesNotMatch(contact, /suspended/);
  assert.doesNotMatch(contact, /revokeUserSessions/);
  assert.match(read("src/app/(private)/board/[id]/page.tsx"), /does not automatically suspend a coach/);
  assert.match(read("src/app/(public)/contact/page.tsx"), /does not automatically suspend a coach/);
  assert.match(read("src/components/report-coach-form.tsx"), /immediately suspends this coach/);
});

test("suspended coaches cannot search, message, or open a player profile", () => {
  assert.match(read("src/app/(private)/coach/search/page.tsx"), /viewer\.coachStatus !== "approved"/);
  assert.match(read("src/app/(private)/coach/messages/page.tsx"), /viewer\.coachStatus !== "approved"/);
  assert.match(read("src/lib/player-access.ts"), /viewer\.coachStatus === "approved"/);
  assert.match(read("src/lib/threads.ts"), /coach\.status !== "approved"/);
  assert.match(read("src/lib/new-player-alert.ts"), /eq\(coaches\.status, "approved"\)/);
  assert.match(read("src/lib/coach-search-alert.ts"), /eq\(coaches\.status, "approved"\)/);
  assert.match(read("src/lib/contact-reply.ts"), /coachStatus !== "approved"/);
});
