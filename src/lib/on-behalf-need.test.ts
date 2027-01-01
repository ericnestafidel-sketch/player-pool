import assert from "node:assert/strict";
import test from "node:test";
import { adminApiAuthorized } from "@/lib/admin-api-auth";
import {
  needPatchIsEmpty,
  onBehalfLimitErrors,
  onBehalfRejection,
  planNeedEdit,
  reassignTargetError,
  relayThreadIds,
  updateNeedForAdmin,
  type NeedEditSource,
} from "@/lib/on-behalf-need";
import { boardNoteError } from "@/lib/board-rules";
import { boardOnBehalfNoteError, notePrivacyError } from "@/lib/player-rules";
import { GET as coachesGET } from "@/app/api/admin/coaches/route";
import { GET as needsGET, PATCH as needsPATCH, POST as needsPOST } from "@/app/api/admin/needs/route";
import { POST as reassignPOST } from "@/app/api/admin/needs/reassign/route";

const TOKEN = "t".repeat(40);

function req(headers: Record<string, string> = {}, method = "GET", body?: unknown): Request {
  return new Request("https://player-pool.net/api/admin/needs", {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function withToken<T>(value: string | undefined, fn: () => Promise<T>): Promise<T> {
  const before = process.env.ADMIN_API_TOKEN;
  if (value === undefined) delete process.env.ADMIN_API_TOKEN;
  else process.env.ADMIN_API_TOKEN = value;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
  }
}

test("admin API auth: only the exact bearer token passes", () => {
  assert.equal(adminApiAuthorized(req({ authorization: "Bearer " + TOKEN }), TOKEN), true);
  assert.equal(adminApiAuthorized(req({ authorization: "bearer " + TOKEN }), TOKEN), true);
  assert.equal(adminApiAuthorized(req(), TOKEN), false);
  assert.equal(adminApiAuthorized(req({ authorization: "Bearer wrong" + TOKEN }), TOKEN), false);
  assert.equal(adminApiAuthorized(req({ authorization: TOKEN }), TOKEN), false);
  assert.equal(adminApiAuthorized(req({ authorization: "Bearer " + TOKEN.slice(0, 20) }), TOKEN), false);
  // Unset or weak configured token: fail closed, even if the header matches.
  assert.equal(adminApiAuthorized(req({ authorization: "Bearer " }), ""), false);
  assert.equal(adminApiAuthorized(req({ authorization: "Bearer short" }), "short"), false);
});

test("admin API routes return 401 without the token or with a wrong token", async () => {
  await withToken(TOKEN, async () => {
    for (const headers of [{}, { authorization: "Bearer nope" }] as Record<string, string>[]) {
      assert.equal((await coachesGET(req(headers))).status, 401);
      assert.equal((await needsGET(req(headers))).status, 401);
      assert.equal((await needsPOST(req(headers, "POST", { coachEmail: "c@example.com" }))).status, 401);
      assert.equal((await needsPATCH(req(headers, "PATCH", { id: NEED, playersNeeded: 1 }))).status, 401);
      assert.equal((await reassignPOST(req(headers, "POST", { needId: NEED, coachEmail: "c@example.com" }))).status, 401);
    }
  });
  await withToken(undefined, async () => {
    assert.equal((await needsPOST(req({ authorization: "Bearer " }, "POST", {}))).status, 401);
    assert.equal((await needsPATCH(req({ authorization: "Bearer " }, "PATCH", {}))).status, 401);
    assert.equal((await coachesGET(req({ authorization: "Bearer undefined" }))).status, 401);
  });
});

test("on-behalf Needs are limited to IN, IL, OH", () => {
  for (const state of ["IN", "il", "Oh"]) assert.equal(onBehalfLimitErrors({ state, ageGroup: "11U" }).state, undefined);
  for (const state of ["KY", "MI", "", "Indiana"]) assert.match(onBehalfLimitErrors({ state, ageGroup: "11U" }).state ?? "", /Indiana, Illinois, or Ohio/);
});

test("on-behalf Needs are limited to 8U through 17U", () => {
  for (const ageGroup of ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U"]) {
    assert.equal(onBehalfLimitErrors({ state: "IN", ageGroup }).ageGroup, undefined);
  }
  for (const ageGroup of ["7U", "18U", "19U", "13U+", ""]) {
    assert.match(onBehalfLimitErrors({ state: "IN", ageGroup }).ageGroup ?? "", /8U through 17U/);
  }
});

test("on-behalf note filter blocks emails, phones, links, names, schools, and towns, but allows county and tournament wording", () => {
  assert.equal(boardOnBehalfNoteError(""), null);
  assert.equal(boardOnBehalfNoteError("Looking for a catcher for the spring season."), null);
  assert.equal(boardOnBehalfNoteError("USSSA tournament in Hamilton County the weekend of March 6."), null);
  assert.match(boardOnBehalfNoteError("Tournament in Fishers the weekend of March 6.") ?? "", /town or city.*county only/i);
  assert.match(boardOnBehalfNoteError("Pickup games in Carmel, USSSA tournament in Noblesville.") ?? "", /county only/i);
  assert.match(boardOnBehalfNoteError("Email coach@example.com") ?? "", /email/);
  assert.match(boardOnBehalfNoteError("Call 317-555-1212") ?? "", /phone/);
  assert.match(boardOnBehalfNoteError("See https://example.com") ?? "", /links/);
  assert.match(boardOnBehalfNoteError("DM us on Instagram") ?? "", /social/);
  assert.match(boardOnBehalfNoteError("Ask for John Smith") ?? "", /name/);
  assert.equal(
    boardOnBehalfNoteError(
      "1-2 openings for the 2027 Spring / Summer season! Competitive AA / AAA environment. (Will play both). ALL POSITIONS WILL BE CONSIDERED, INCLUDING INFIELD! Our own 6 field complex • 7,000+ sqft private indoor facility with 24/7 access (reservation and some walk-in availability). • Professional training staff • Private and small group lessons • 9-10 tournaments (including 1 out of state) Late Winter Indoor Practices start January 15th!",
    ),
    null,
  );
  assert.match(boardOnBehalfNoteError("Players from Carmel High School welcome") ?? "", /school/);
  // Player-profile notes keep the town filter.
  assert.match(notePrivacyError("Tournament in Fishers") ?? "", /town/);
});

test("a coach who does not exist or is not approved is rejected", () => {
  const good = { state: "IN", ageGroup: "11U", notes: "Need a catcher." };
  const missing = onBehalfRejection(
    { exists: false, approved: false, status: null, coachId: null, teamName: null },
    good,
  );
  assert.equal(missing?.status, 404);
  for (const status of ["pending", "denied", "suspended"] as const) {
    const rejected = onBehalfRejection(
      { exists: true, approved: false, status, coachId: "c1", teamName: "Team" },
      good,
    );
    assert.equal(rejected?.status, 409);
    assert.match(rejected?.error ?? "", /not approved/);
  }
  assert.equal(
    onBehalfRejection({ exists: true, approved: true, status: "approved", coachId: "c1", teamName: "Team" }, good),
    null,
  );
  // An approved coach still cannot get a Need outside the limits or with a blocked note.
  const approved = { exists: true, approved: true, status: "approved" as const, coachId: "c1", teamName: "Team" };
  assert.equal(onBehalfRejection(approved, { ...good, state: "KY" })?.status, 400);
  assert.equal(onBehalfRejection(approved, { ...good, ageGroup: "8U" }), null);
  assert.equal(onBehalfRejection(approved, { ...good, ageGroup: "7U" })?.status, 400);
  assert.equal(onBehalfRejection(approved, { ...good, ageGroup: "18U" })?.status, 400);
  assert.equal(onBehalfRejection(approved, { ...good, ageGroup: "17U" }), null);
  assert.equal(onBehalfRejection(approved, { ...good, notes: "Tournament in Fishers" })?.status, 400);
  assert.equal(onBehalfRejection(approved, { ...good, notes: "Call 317-555-1212" })?.status, 400);
});

const NEED = "6a1c5d0e-0f3a-4a8e-9a39-2f7d7a5f8b11";
const missingCoach = { exists: false, approved: false, status: null, coachId: null, teamName: null };
const approvedCoach = { exists: true, approved: true, status: "approved" as const, coachId: "coach-new", teamName: "New" };

test("reassign returns 404 for a missing coach and 409 when the coach is not approved", () => {
  assert.equal(reassignTargetError({ id: NEED }, missingCoach)?.status, 404);
  for (const status of ["pending", "denied", "suspended"] as const) {
    const rejected = reassignTargetError(
      { id: NEED },
      { exists: true, approved: false, status, coachId: "c1", teamName: "Team" },
    );
    assert.equal(rejected?.status, 409, status);
    assert.match(rejected?.error ?? "", /not approved/);
  }
  assert.equal(reassignTargetError(null, approvedCoach)?.status, 404);
  assert.equal(reassignTargetError({ id: NEED }, approvedCoach), null);
  assert.equal(reassignTargetError({ id: NEED }, { error: "Give the coach's account email (coachEmail) or id (coachId)." })?.status, 400);
});

test("relay threads for parents who applied move to the new coach, including a need posted under another coach", () => {
  const moved = relayThreadIds({
    fromCoachId: "admin-coach",
    toCoachId: "coach-new",
    applicantParentIds: ["parent-1"],
    players: [
      { id: "player-1", parentId: "parent-1" },
      { id: "player-2", parentId: "parent-2" },
    ],
    threads: [
      { id: "thread-apply", coachId: "admin-coach", playerId: "player-1" },
      { id: "thread-other-parent", coachId: "admin-coach", playerId: "player-2" },
      { id: "thread-already-new", coachId: "coach-new", playerId: "player-1" },
    ],
  });
  assert.deepEqual(moved, ["thread-apply"]);
  assert.deepEqual(
    relayThreadIds({
      fromCoachId: "coach-new",
      toCoachId: "coach-new",
      applicantParentIds: ["parent-1"],
      players: [{ id: "player-1", parentId: "parent-1" }],
      threads: [{ id: "thread-apply", coachId: "coach-new", playerId: "player-1" }],
    }),
    [],
  );
});

test("reassign route rejects a bad body before it touches a coach", async () => {
  await withToken(TOKEN, async () => {
    const auth = { authorization: "Bearer " + TOKEN };
    assert.equal((await reassignPOST(req(auth, "POST", {}))).status, 400);
    assert.equal((await reassignPOST(req(auth, "POST", { needId: "nope", coachEmail: "c@example.com" }))).status, 404);
    assert.equal((await reassignPOST(req(auth, "POST", { needId: NEED }))).status, 400);
    const missing = await reassignPOST(req(auth, "POST", { needId: NEED, coachEmail: "c@example.com" }));
    assert.equal(missing.status, 400);
    const body = (await missing.json()) as { error?: string };
    assert.match(body.error ?? "", /Database is not configured/);
  });
});

function stored(overrides: Partial<NeedEditSource> = {}): NeedEditSource {
  return {
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Hamilton",
    teamName: "Indy Travel",
    eventName: null,
    startsOn: "2027-06-12",
    endsOn: "2027-06-13",
    closesOn: "2027-06-11",
    playersNeeded: 1,
    notes: "Need a pitcher for the weekend.",
    neededBy: null,
    fillIn: false,
    ...overrides,
    pickupEvent: overrides.pickupEvent ?? null,
  };
}

test("an admin edit changes only the fields that were sent", () => {
  assert.equal(needPatchIsEmpty({}), true);
  assert.equal(needPatchIsEmpty({ playersNeeded: "2" }), false);
  const count = planNeedEdit(stored(), { playersNeeded: "2" });
  assert.equal(count.ok, true);
  if (!count.ok) return;
  assert.deepEqual(count.set, { playersNeeded: 2 });
  const dates = planNeedEdit(stored(), { startsOn: "2027-06-20", endsOn: "2027-06-21" });
  assert.equal(dates.ok, true);
  if (!dates.ok) return;
  assert.equal(dates.set.closesOn, undefined);
  assert.equal(dates.set.expiresAt, undefined);
  assert.equal(dates.set.notes, undefined);
  assert.deepEqual(dates.set, { startsOn: "2027-06-20", endsOn: "2027-06-21", neededThrough: "2027-06-21" });
});

test("admin edit dates follow the coach edit rules", () => {
  // closesOn may be before the start. It may not be after the end. The same day as either is allowed.
  const beforeStart = planNeedEdit(stored(), { closesOn: "2027-06-01" });
  assert.equal(beforeStart.ok, true);
  if (beforeStart.ok) {
    assert.equal(beforeStart.set.closesOn, "2027-06-01");
    assert.ok(beforeStart.set.expiresAt instanceof Date);
  }
  const onStart = planNeedEdit(stored(), { closesOn: "2027-06-12" });
  const onEnd = planNeedEdit(stored(), { closesOn: "2027-06-13" });
  assert.equal(onStart.ok, true);
  assert.equal(onEnd.ok, true);
  const afterEnd = planNeedEdit(stored(), { closesOn: "2027-06-14" });
  assert.equal(afterEnd.ok, false);
  if (!afterEnd.ok) assert.match(afterEnd.fieldErrors.closesOn ?? "", /after the end/);
  const endBeforeStart = planNeedEdit(stored(), { endsOn: "2027-06-11" });
  assert.equal(endBeforeStart.ok, false);
  if (!endBeforeStart.ok) assert.match(endBeforeStart.fieldErrors.endsOn ?? "", /before the start/);
  const sameDay = planNeedEdit(stored(), { startsOn: "2027-06-13", endsOn: "2027-06-13", closesOn: "2027-06-13" });
  assert.equal(sameDay.ok, true);
  // A blank close date uses the day before the start. Omitting it keeps the stored date.
  const blank = planNeedEdit(stored(), { closesOn: "" });
  assert.equal(blank.ok, true);
  if (blank.ok) assert.equal(blank.set.closesOn, "2027-06-11");
  const kept = planNeedEdit(stored({ closesOn: "2027-06-10" }), { playersNeeded: "1" });
  assert.equal(kept.ok, true);
  if (kept.ok) assert.equal(kept.set.closesOn, undefined);
  const impossible = planNeedEdit(stored(), { startsOn: "2027-02-31" });
  assert.equal(impossible.ok, false);
  if (!impossible.ok) assert.match(impossible.fieldErrors.startsOn ?? "", /start date/);
  // Moving the end before the stored close date is rejected until closesOn is sent too.
  const shortened = planNeedEdit(stored(), { startsOn: "2027-06-09", endsOn: "2027-06-10" });
  assert.equal(shortened.ok, false);
  if (!shortened.ok) assert.match(shortened.fieldErrors.closesOn ?? "", /after the end/);
});

test("an admin edit uses the public note filter and the rest of the coach field checks", () => {
  const named = planNeedEdit(stored(), { notes: "Ask for John Smith" });
  assert.equal(named.ok, false);
  if (!named.ok) assert.equal(named.fieldErrors.notes, boardNoteError("Ask for John Smith"));
  for (const notes of ["Call 317-555-1212", "Email coach@example.com", "Tournament in Fishers"]) {
    const rejected = planNeedEdit(stored(), { notes });
    assert.equal(rejected.ok, false, notes);
    if (!rejected.ok) assert.equal(rejected.fieldErrors.notes, boardOnBehalfNoteError(notes));
  }
  const clean = planNeedEdit(stored(), { notes: "  Looking for a catcher in Hamilton County.  " });
  assert.equal(clean.ok, true);
  if (clean.ok) assert.deepEqual(clean.set, { notes: "Looking for a catcher in Hamilton County." });
  const cleared = planNeedEdit(stored(), { notes: "   " });
  assert.equal(cleared.ok, true);
  if (cleared.ok) assert.equal(cleared.set.notes, null);
  // A stored note that fails today's filter blocks an edit that does not replace it.
  const blocked = planNeedEdit(stored({ notes: "Call 317-555-1212" }), { playersNeeded: "2" });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.match(blocked.fieldErrors.notes ?? "", /phone/);
  assert.equal(planNeedEdit(stored(), { playersNeeded: "0" }).ok, false);
  assert.equal(planNeedEdit(stored(), { playersNeeded: "100" }).ok, false);
  assert.equal(planNeedEdit(stored(), { ageGroup: "18U" }).ok, false);
  assert.equal(planNeedEdit(stored(), { ageGroup: "13U+" }).ok, false);
  const legacy = planNeedEdit(stored({ ageGroup: "13U+" }), { playersNeeded: "2" });
  assert.equal(legacy.ok, true);
  if (legacy.ok) assert.equal(legacy.set.ageGroup, undefined);
  const age = planNeedEdit(stored(), { ageGroup: "17U" });
  assert.equal(age.ok, true);
  if (age.ok) assert.equal(age.set.ageGroup, "17U");
  const state = planNeedEdit(stored(), { state: "KY" });
  assert.equal(state.ok, false);
  if (!state.ok) assert.match(state.fieldErrors.state ?? "", /Indiana, Illinois, and Ohio/);
  const moved = planNeedEdit(stored(), { state: "oh", county: "franklin county" });
  assert.equal(moved.ok, true);
  if (moved.ok) assert.deepEqual(moved.set, { state: "OH", county: "Franklin" });
  assert.equal(planNeedEdit(stored(), { county: "Fishers" }).ok, false);
  assert.equal(planNeedEdit(stored(), { positions: [] }).ok, false);
  assert.equal(planNeedEdit(stored(), { skillLevels: ["Major", "AAA", "AA"] }).ok, false);
  const clearedLevels = planNeedEdit(stored(), { skillLevels: [] });
  assert.equal(clearedLevels.ok, true);
  if (clearedLevels.ok) assert.deepEqual(clearedLevels.set, { skillLevels: [] });
  const blanks = planNeedEdit(stored(), { skillLevels: ["", "   "] });
  assert.equal(blanks.ok, true);
  if (blanks.ok) assert.deepEqual(blanks.set.skillLevels, []);
  const trimmed = planNeedEdit(stored(), { skillLevels: ["  AA  ", "Major"] });
  assert.equal(trimmed.ok, true);
  if (trimmed.ok) assert.deepEqual(trimmed.set.skillLevels, ["AA", "Major"]);
  const unknown = planNeedEdit(stored(), { skillLevels: ["Club"] });
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.match(unknown.fieldErrors.skillLevels ?? "", /from the list/);
  const duplicate = planNeedEdit(stored(), { skillLevels: ["AA", "AA"] });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.match(duplicate.fieldErrors.skillLevels ?? "", /two different/);
  const positions = planNeedEdit(stored(), { positions: ["Pitcher", "Catcher"] });
  assert.equal(positions.ok, true);
  if (positions.ok) assert.deepEqual(positions.set.positions, ["Pitcher", "Catcher"]);
  // Team name and event name stay stored. A bad event name does not block an edit, and it is not rewritten.
  const keptName = planNeedEdit(
    stored({ teamName: "X", eventName: "Email coach@example.com" }),
    { playersNeeded: "2" },
  );
  assert.equal(keptName.ok, true);
  if (keptName.ok) assert.deepEqual(keptName.set, { playersNeeded: 2 });
});

test("PATCH rejects a bad body before it touches a Need", async () => {
  await withToken(TOKEN, async () => {
    const auth = { authorization: "Bearer " + TOKEN };
    const raw = (body: string) =>
      new Request("https://player-pool.net/api/admin/needs", {
        method: "PATCH",
        headers: { authorization: auth.authorization, "content-type": "application/json" },
        body,
      });
    assert.equal((await needsPATCH(raw("not-json"))).status, 400);
    assert.equal((await needsPATCH(raw("[]"))).status, 400);
    const missingId = await needsPATCH(req(auth, "PATCH", { playersNeeded: 2 }));
    assert.equal(missingId.status, 400);
    assert.match(((await missingId.json()) as { error?: string }).error ?? "", /id/);
    assert.equal((await needsPATCH(req(auth, "PATCH", { id: "nope", playersNeeded: 2 }))).status, 404);
    const empty = await needsPATCH(req(auth, "PATCH", { id: NEED }));
    assert.equal(empty.status, 400);
    assert.match(((await empty.json()) as { error?: string }).error ?? "", /at least one field/);
    const ignored = await needsPATCH(req(auth, "PATCH", { id: NEED, eventName: "Fishers Classic", teamName: "Other" }));
    assert.equal(ignored.status, 400);
    assert.match(((await ignored.json()) as { error?: string }).error ?? "", /at least one field/);
    const noDb = await needsPATCH(req(auth, "PATCH", { id: NEED, playersNeeded: 2 }));
    assert.equal(noDb.status, 400);
    assert.match(((await noDb.json()) as { error?: string }).error ?? "", /Database is not configured/);
    const clearLevels = await needsPATCH(req(auth, "PATCH", { id: NEED, skillLevels: [] }));
    assert.equal(clearLevels.status, 400);
    const clearBody = (await clearLevels.json()) as { error?: string; fieldErrors?: Record<string, string> };
    assert.match(clearBody.error ?? "", /Database is not configured/);
    assert.equal(clearBody.fieldErrors?.skillLevels, undefined);
    const postNone = await needsPOST(req(auth, "POST", { coachEmail: "coach@example.com", skillLevels: [] }));
    assert.equal(postNone.status, 400);
    const postBody = (await postNone.json()) as { error?: string; fieldErrors?: Record<string, string> };
    assert.match(postBody.error ?? "", /Database is not configured/);
    assert.equal(postBody.fieldErrors?.skillLevels, undefined);
    assert.doesNotMatch(`${postBody.error ?? ""} ${postBody.fieldErrors?.skillLevels ?? ""}`, /at least one USSSA/);
    const direct = await updateNeedForAdmin(NEED, { notes: "Need a catcher." });
    assert.equal(direct.ok, false);
    if (!direct.ok) assert.match(direct.error ?? "", /Database is not configured/);
  });
});
