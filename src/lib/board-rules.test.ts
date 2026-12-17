import assert from "node:assert/strict";
import test from "node:test";
import { boardGate, canPostBoard, canReadBoard } from "@/lib/board";
import {
  boardCloseWarning,
  boardExpiresAt,
  boardFieldError,
  boardNeedChips,
  boardNeedFacts,
  boardNeedLine,
  boardNeedState,
  boardNeedTitle,
  boardNoteError,
  boardSchedule,
  needStillOpen,
  openNeedsCopy,
  sortBoardPosts,
} from "@/lib/board-rules";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS, boardAgeOptions } from "@/lib/coach-options";
import type { Viewer } from "@/lib/viewer";

function viewer(partial: Partial<Viewer>): Viewer {
  return {
    userId: "user",
    role: null,
    coachStatus: null,
    signupIntent: null,
    emailVerified: false,
    ...partial,
  };
}

test("the public need count has no post details", () => {
  assert.equal(openNeedsCopy(0, ["IN", "IL", "OH"]), "No open needs right now — check back soon.");
  assert.equal(openNeedsCopy(3, ["IN", "IL", "OH"]), "3 open needs in IN/IL/OH right now.");
  assert.equal(openNeedsCopy(1, ["IN", "IL", "OH"]), "1 open need in IN/IL/OH right now.");
});

test("only approved coaches and verified parents can read needs", () => {
  const approved = viewer({ role: "coach", coachStatus: "approved", emailVerified: true });
  assert.equal(canReadBoard(viewer({ role: "parent", emailVerified: true })), true);
  assert.equal(canReadBoard(viewer({ role: "parent", emailVerified: false })), false);
  assert.equal(canReadBoard(approved), true);
  assert.equal(canPostBoard(approved), true);
  assert.equal(canReadBoard(viewer({ role: "coach", coachStatus: "approved" })), false);
  assert.equal(canReadBoard(viewer({ role: "coach", coachStatus: "pending", emailVerified: true })), false);
  assert.equal(canReadBoard(viewer({ role: "admin" })), true);
  assert.equal(boardGate(viewer({ emailVerified: false })), "verify-email");
  assert.equal(boardGate(viewer({ emailVerified: true })), "finish-setup");
  assert.equal(
    boardGate(viewer({ role: "coach", coachStatus: "pending", emailVerified: true })),
    "pending",
  );
});

test("board notes reject contact details and links", () => {
  assert.equal(boardNoteError(""), null);
  assert.equal(boardNoteError("Need a catcher for two weekends."), null);
  assert.match(boardNoteError("Email me at coach@example.com") ?? "", /email/);
  assert.match(boardNoteError("Call 317-555-1212") ?? "", /phone/);
  assert.match(boardNoteError("See https://example.com/team") ?? "", /link/);
});

test("a board post expires at season end or 60 days, whichever is sooner", () => {
  const now = new Date("2026-11-22T17:00:00.000Z");
  const soon = new Date("2026-12-01T00:00:00.000Z");
  const later = new Date("2027-08-01T00:00:00.000Z");
  assert.equal(boardExpiresAt(now, soon, null).toISOString(), soon.toISOString());
  assert.equal(boardExpiresAt(now, later, null).toISOString(), new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString());
  assert.equal(boardExpiresAt(now, later, soon).toISOString(), soon.toISOString());
});

test("a need requires event dates, a player count, and a close date", () => {
  const blank = boardSchedule({
    startsOn: "2026-11-21",
    endsOn: "2026-11-22",
    closesOn: "",
    playersNeeded: "1",
    eventName: "",
  });
  assert.deepEqual(blank.errors, {});
  assert.equal(blank.closesOn, "2026-11-20");
  assert.equal(blank.playersNeeded, 1);
  const late = boardSchedule({
    startsOn: "2026-11-21",
    endsOn: "2026-11-22",
    closesOn: "2026-11-23",
    playersNeeded: "0",
    eventName: "Email coach@example.com",
  });
  assert.match(late.errors.closesOn ?? "", /after the end/);
  assert.match(late.errors.playersNeeded ?? "", /1/);
  assert.match(late.errors.eventName ?? "", /email/i);
});

test("open needs stay listed through the close date and the end date", () => {
  const during = new Date("2026-11-20T17:00:00.000Z");
  const after = new Date("2026-11-21T17:00:00.000Z");
  assert.equal(needStillOpen("2026-11-20", "2026-11-22", during), true);
  assert.equal(needStillOpen("2026-11-20", "2026-11-22", after), false);
  assert.equal(needStillOpen("2026-11-22", "2026-11-20", after), false);
});

test("the board list line has no team name", () => {
  const line = boardNeedLine({
    ageGroup: "12U",
    positions: ["P"],
    skillLevels: ["AA"],
    county: "Marion",
    state: "IN",
    eventName: null,
    startsOn: "2026-11-21",
    endsOn: "2026-11-22",
    playersNeeded: 1,
    closesOn: "2026-11-20",
  });
  assert.equal(line, "12U · P · USSSA AA · Marion Co., IN · Nov 21–22 · 1 needed · closes Nov 20");
  assert.equal(line.includes("Storm"), false);
});

test("the board list line shortens county and position labels", () => {
  const line = boardNeedLine({
    ageGroup: "10U",
    positions: ["Pitcher", "Catcher", "First base", "Utility"],
    skillLevels: ["AA", "A"],
    county: "Montgomery County",
    state: "IN",
    eventName: "1-2 Open spots for Full-time player",
    startsOn: "2026-11-19",
    endsOn: "2027-09-01",
    playersNeeded: 2,
    closesOn: "2027-03-01",
  });
  assert.equal(
    line,
    "10U · P, C, 1B, UT · USSSA AA / USSSA A · Montgomery Co., IN · 1-2 Open spots for Full-time player · Nov 19, 2026–Sep 1, 2027 · 2 needed · closes Mar 1",
  );
});


test("a close date before the event start is allowed but gets a warning", () => {
  const early = boardSchedule({
    startsOn: "2026-12-12",
    endsOn: "2026-12-13",
    closesOn: "2026-12-10",
    playersNeeded: "1",
    eventName: "",
  });
  assert.deepEqual(early.errors, {});
  assert.equal(early.closesOn, "2026-12-10");
  assert.match(boardCloseWarning("2026-12-12", "2026-12-10") ?? "", /before the event starts/);
  // A blank close date becomes the day before the start, which is the normal default, so no warning.
  assert.equal(boardCloseWarning("2026-12-12", ""), null);
});

test("no close-date warning when the close date is on or after the event start", () => {
  assert.equal(boardCloseWarning("2026-12-12", "2026-12-12"), null);
  assert.equal(boardCloseWarning("2026-12-12", "2026-12-13"), null);
  assert.equal(boardCloseWarning("", "2026-12-10"), null);
});

test("an end date before the start date is still blocked", () => {
  const bad = boardSchedule({
    startsOn: "2026-12-13",
    endsOn: "2026-12-12",
    closesOn: "",
    playersNeeded: "1",
    eventName: "",
  });
  assert.match(bad.errors.endsOn ?? "", /end date cannot be before the start/);
});

const NEED = {
  ageGroup: "10U",
  positions: ["Pitcher", "Catcher", "First base", "Utility"],
  skillLevels: ["AA", "USSSA A"],
  county: "Montgomery",
  state: "IN",
  eventName: "1-2 Open spots for Full-time player",
  startsOn: "2026-11-19",
  endsOn: "2027-09-01",
  playersNeeded: 2,
  closesOn: "2027-03-01",
};

test("need title is age plus positions only", () => {
  assert.equal(boardNeedTitle(NEED), "10U · P, C, 1B, UT");
  assert.equal(boardNeedTitle({ ageGroup: "12U", positions: [] }), "12U");
});

test("need chips are the USSSA levels and county/state", () => {
  assert.deepEqual(boardNeedChips(NEED), ["USSSA AA", "USSSA A", "Montgomery Co., IN"]);
});

function needFields(skillLevels: string[]) {
  return boardFieldError({
    teamName: "Storm",
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels,
    state: "IN",
    county: "Marion",
    notes: "",
    ageLabels: boardAgeOptions(),
    levelLabels: [...BASEBALL_LEVELS],
    positionLabels: [...BASEBALL_POSITIONS],
  });
}

test("a Need can list zero, one, or two USSSA skill levels", () => {
  assert.equal(needFields([]).skillLevels, undefined);
  assert.equal(needFields(["AA"]).skillLevels, undefined);
  assert.equal(needFields(["  AA  ", "Major"]).skillLevels, undefined);
  assert.equal(needFields(["", "   "]).skillLevels, undefined);
  assert.match(needFields(["AA", "A", "Major"]).skillLevels ?? "", /at most two/);
  assert.match(needFields(["Open"]).skillLevels ?? "", /from the list/);
  assert.match(needFields(["AA", "not-a-level"]).skillLevels ?? "", /from the list/);
  assert.match(needFields(["AA", "AA"]).skillLevels ?? "", /two different/);
});

test("a Need with no skill level has a clean title, line, and chips", () => {
  const open = { ...NEED, skillLevels: [] as string[] };
  assert.equal(boardNeedTitle(open), "10U · P, C, 1B, UT");
  const line = boardNeedLine(open);
  assert.equal(
    line,
    "10U · P, C, 1B, UT · Montgomery Co., IN · 1-2 Open spots for Full-time player · Nov 19, 2026–Sep 1, 2027 · 2 needed · closes Mar 1",
  );
  assert.equal(line.includes("USSSA"), false);
  assert.equal(line.includes("·  ·"), false);
  assert.equal(line.includes(",,"), false);
  assert.deepEqual(boardNeedChips(open), ["Montgomery Co., IN"]);
  assert.deepEqual(boardNeedChips({ ...open, skillLevels: ["", "  "] }), ["Montgomery Co., IN"]);
  assert.deepEqual(boardNeedChips({ ...open, skillLevels: ["AA", "", "AA"] }), ["USSSA AA", "Montgomery Co., IN"]);
});

test("need facts are one line each and carry no team, coach, or contact details", () => {
  assert.deepEqual(boardNeedFacts(NEED), [
    "1-2 Open spots for Full-time player",
    "2 players needed",
    "Nov 19, 2026–Sep 1, 2027",
    "Closes Mar 1",
  ]);
  assert.deepEqual(boardNeedFacts({ ...NEED, eventName: " ", playersNeeded: 1 }).slice(0, 1), ["1 player needed"]);
});

test("the title and the card line list the same positions", () => {
  assert.ok(boardNeedLine({ ...NEED }).startsWith(boardNeedTitle(NEED)));
});

test("need state: open, filled by the coach, or closed by date", () => {
  const now = new Date("2027-01-15T17:00:00Z");
  const base = { closedAt: null, closesOn: "2027-03-01", endsOn: "2027-09-01" };
  assert.equal(boardNeedState(base, now), "open");
  assert.equal(boardNeedState({ ...base, closedAt: new Date("2027-01-10T00:00:00Z") }, now), "filled");
  assert.equal(boardNeedState({ ...base, closesOn: "2027-01-10" }, now), "closed");
  assert.equal(boardNeedState({ ...base, closesOn: "2027-01-10", endsOn: "2027-01-12" }, now), "closed");
});

test("open needs sort first (newest first), then filled or closed needs (latest end first)", () => {
  const mk = (id: string, needState: "open" | "filled" | "closed", created: string, closedAt: string | null, closesOn: string) => ({
    id,
    needState,
    createdAt: new Date(created),
    closedAt: closedAt ? new Date(closedAt) : null,
    closesOn,
  });
  const sorted = sortBoardPosts([
    mk("closed-old", "closed", "2027-01-01T00:00:00Z", null, "2027-01-05"),
    mk("open-old", "open", "2027-01-02T00:00:00Z", null, "2027-03-01"),
    mk("filled", "filled", "2027-01-03T00:00:00Z", "2027-01-12T00:00:00Z", "2027-03-01"),
    mk("open-new", "open", "2027-01-09T00:00:00Z", null, "2027-03-01"),
    mk("closed-new", "closed", "2027-01-04T00:00:00Z", null, "2027-01-10"),
  ]);
  assert.deepEqual(
    sorted.map((post) => post.id),
    ["open-new", "open-old", "filled", "closed-new", "closed-old"],
  );
});
