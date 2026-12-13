import assert from "node:assert/strict";
import test from "node:test";
import { adminApiAuthorized } from "@/lib/admin-api-auth";
import { onBehalfLimitErrors, onBehalfRejection, reassignTargetError, relayThreadIds } from "@/lib/on-behalf-need";
import { boardOnBehalfNoteError, notePrivacyError } from "@/lib/player-rules";
import { GET as coachesGET } from "@/app/api/admin/coaches/route";
import { GET as needsGET, POST as needsPOST } from "@/app/api/admin/needs/route";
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
      assert.equal((await reassignPOST(req(headers, "POST", { needId: NEED, coachEmail: "c@example.com" }))).status, 401);
    }
  });
  await withToken(undefined, async () => {
    assert.equal((await needsPOST(req({ authorization: "Bearer " }, "POST", {}))).status, 401);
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
