import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { handlePlayerAlertRetro, POST as retroPOST } from "@/app/api/admin/player-alerts/retro/route";
import { findCounty, milesBetween, NEARBY_MILES } from "@/lib/county-distance";
import {
  parseRetroBody,
  planPlayerAlertRetro,
  PLAYER_ALERT_RETRO_CONFIRM,
  PLAYER_ALERT_RETRO_DEFAULT_DAYS,
  toRetroHttpBody,
  type RetroPlanNeed,
  type RetroPlanPlayer,
  type RetroRunResult,
} from "@/lib/player-alert-retro";

/** Noon in Indiana on this date, so "today" for open-Need dates is 2026-06-15. */
const NOW = new Date("2026-06-15T16:00:00.000Z");
const NEED_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_ID = "55555555-5555-4555-8555-555555555555";

function county(state: string, name: string) {
  const found = findCounty(state, name);
  assert.ok(found, `${name}, ${state} should resolve`);
  return found;
}

function retroNeed(overrides: Partial<RetroPlanNeed> = {}): RetroPlanNeed {
  return {
    id: NEED_ID,
    coachId: "coach-1",
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IL",
    county: "Cook",
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
    closesOn: "2026-06-20",
    closedAt: null,
    hiddenAt: null,
    removedAt: null,
    coachStatus: "approved",
    coachState: "IL",
    coachCounty: "Cook",
    coachEmail: "coach@example.com",
    coachAlerts: true,
    ...overrides,
  };
}

function retroPlayer(overrides: Partial<RetroPlanPlayer> = {}): RetroPlanPlayer {
  return {
    id: PLAYER_ID,
    publicNumber: 140,
    parentId: "parent-1",
    ageGroup: "12U",
    positions: ["Pitcher", "Shortstop"],
    skillLevels: ["AA"],
    state: "IL",
    county: "Will",
    adminTest: false,
    paused: false,
    deletedAt: null,
    listingOpen: true,
    status: "full",
    createdAt: new Date("2026-06-14T16:00:00.000Z"),
    blocked: false,
    email: "parent@example.com",
    needAlerts: true,
    alreadySent: false,
    ...overrides,
  };
}

function plan(players: RetroPlanPlayer[], need: RetroPlanNeed = retroNeed(), extra: { sinceDays?: number; playerNumber?: number } = {}) {
  return planPlayerAlertRetro({ need, players, now: NOW, ...extra });
}

test("a Will County player matches a Cook County Need inside 45 miles", () => {
  assert.equal(NEARBY_MILES, 45);
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "Will")) > 25);
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "Will")) <= NEARBY_MILES);
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "McHenry")) > NEARBY_MILES);
  const matched = plan([retroPlayer(), retroPlayer({ id: "66666666-6666-4666-8666-666666666666", publicNumber: 141, parentId: "parent-2", county: "McHenry", email: "other@example.com" })]);
  assert.equal(matched.matchedPlayersCount, 1);
  assert.equal(matched.parentWouldReceive, true);
  assert.equal(matched.coachWouldReceive, true);
  assert.deepEqual(matched.matchedPlayerIds, [PLAYER_ID]);
});

test("Utility on a Need or a player matches any position for the retro alert", () => {
  const infield = retroPlayer({ positions: ["Shortstop", "Pitcher"] });
  const utility = retroPlayer({ positions: ["Utility"] });
  assert.equal(plan([infield], retroNeed({ positions: ["Utility"] })).matchedPlayersCount, 1);
  assert.equal(plan([infield], retroNeed({ positions: ["Utility"] })).parentWouldReceive, true);
  assert.equal(plan([infield], retroNeed({ positions: ["Utility"] })).coachWouldReceive, true);
  assert.equal(plan([utility], retroNeed({ positions: ["Catcher"] })).matchedPlayersCount, 1);
  assert.equal(plan([utility], retroNeed({ positions: ["Catcher"] })).coachWouldReceive, true);
  assert.equal(plan([retroPlayer({ positions: ["Pitcher"] })], retroNeed({ positions: ["Catcher"] })).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ positions: [] })], retroNeed({ positions: ["Utility"] })).matchedPlayersCount, 0);
});

test("skill level is optional, and a listed level still has to match", () => {
  assert.equal(plan([retroPlayer({ skillLevels: ["Major"] })], retroNeed({ skillLevels: [] })).matchedPlayersCount, 1);
  assert.equal(plan([retroPlayer({ skillLevels: [] })], retroNeed({ skillLevels: [] })).parentWouldReceive, true);
  assert.equal(plan([retroPlayer()], retroNeed({ skillLevels: ["Major"] })).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ positions: ["Catcher"] })]).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ ageGroup: "10U" })]).matchedPlayersCount, 0);
});

test("opt-out, a missing email, and the sent-log do not send another parent email", () => {
  const optedOut = plan([retroPlayer({ needAlerts: false })]);
  assert.equal(optedOut.matchedPlayersCount, 1);
  assert.equal(optedOut.parentWouldReceive, false);
  assert.equal(optedOut.coachWouldReceive, true);
  assert.equal(plan([retroPlayer({ email: "  " })]).parentWouldReceive, false);
  const sent = plan([retroPlayer({ alreadySent: true })]);
  assert.equal(sent.matchedPlayersCount, 1);
  assert.equal(sent.parentWouldReceive, false);
  assert.equal(sent.coachWouldReceive, true);
});

test("TEST, paused, closed, hidden, and far listings are not matches", () => {
  assert.equal(plan([retroPlayer({ adminTest: true })]).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ paused: true })]).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ deletedAt: NOW })]).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer({ listingOpen: false })]).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer()], retroNeed({ hiddenAt: NOW })).matchedPlayersCount, 0);
  assert.equal(plan([retroPlayer()], retroNeed({ closedAt: NOW })).coachWouldReceive, false);
  assert.equal(plan([retroPlayer()], retroNeed({ coachStatus: "pending" })).parentWouldReceive, false);
});

test("coach retro emails use the last 7 days unless a player number is named", () => {
  assert.equal(PLAYER_ALERT_RETRO_DEFAULT_DAYS, 7);
  const older = retroPlayer({ createdAt: new Date("2026-06-01T16:00:00.000Z") });
  const alsoOlder = retroPlayer({
    id: "77777777-7777-4777-8777-777777777777",
    publicNumber: 200,
    parentId: "parent-2",
    email: "other@example.com",
    createdAt: new Date("2026-06-01T16:00:00.000Z"),
  });
  const recent = plan([older]);
  assert.equal(recent.parentWouldReceive, true);
  assert.equal(recent.coachWouldReceive, false);
  assert.equal(plan([older], retroNeed(), { sinceDays: 20 }).coachWouldReceive, true);
  const named = plan([older, alsoOlder], retroNeed(), { playerNumber: 140 });
  assert.equal(named.matchedPlayersCount, 2);
  assert.equal(named.parentWouldReceive, true);
  assert.deepEqual(named.coachPlayerIds, [PLAYER_ID]);
  const missed = plan([older], retroNeed(), { playerNumber: 999 });
  assert.equal(missed.matchedPlayersCount, 1);
  assert.equal(missed.parentWouldReceive, true);
  assert.equal(missed.coachWouldReceive, false);
  assert.equal(plan([retroPlayer({ blocked: true })]).coachWouldReceive, false);
  assert.equal(plan([retroPlayer({ status: "not" })]).coachWouldReceive, false);
  assert.equal(plan([retroPlayer({ status: "not" })]).parentWouldReceive, true);
  assert.equal(plan([retroPlayer()], retroNeed({ coachAlerts: false })).coachWouldReceive, false);
  assert.equal(plan([retroPlayer()], retroNeed({ coachEmail: null })).coachWouldReceive, false);
});

test("the retro HTTP body is counts and booleans only", () => {
  const matched = plan([retroPlayer({ email: "secret-parent@example.com" })]);
  const dry = toRetroHttpBody({
    ok: true,
    dryRun: true,
    needId: NEED_ID,
    matchedPlayersCount: matched.matchedPlayersCount,
    coachWouldReceive: matched.coachWouldReceive,
    parentWouldReceive: matched.parentWouldReceive,
  });
  assert.deepEqual(dry, {
    ok: true,
    dryRun: true,
    needId: NEED_ID,
    matchedPlayersCount: 1,
    coachWouldReceive: true,
    parentWouldReceive: true,
  });
  const confirmed = toRetroHttpBody({
    ok: true,
    dryRun: false,
    needId: NEED_ID,
    parentSent: 1,
    coachSent: 1,
  });
  assert.deepEqual(confirmed, { ok: true, dryRun: false, needId: NEED_ID, parentSent: 1, coachSent: 1 });
  const packed = `${JSON.stringify(dry)}\n${JSON.stringify(confirmed)}`;
  for (const secret of ["secret-parent", "@example.com", "Will", "Cook", "Johnny", "317", PLAYER_ID, "coach@"]) {
    assert.equal(packed.includes(secret), false, secret);
  }
});

test("confirm must be the exact phrase, and the day window defaults to 7", () => {
  const missing = parseRetroBody({ needId: NEED_ID });
  assert.equal(missing.ok && missing.dryRun, true);
  assert.equal(missing.ok && missing.sinceDays, 7);
  const wrong = parseRetroBody({ needId: NEED_ID, confirm: "send" });
  assert.equal(wrong.ok && wrong.dryRun, true);
  const confirmed = parseRetroBody({ needId: NEED_ID, confirm: PLAYER_ALERT_RETRO_CONFIRM, playerNumber: 140, sinceDays: 3 });
  assert.equal(confirmed.ok && confirmed.dryRun, false);
  assert.equal(confirmed.ok && confirmed.playerNumber, 140);
  assert.equal(confirmed.ok && confirmed.sinceDays, 3);
  assert.equal(parseRetroBody({}).ok, false);
  assert.equal(parseRetroBody({ needId: "not-a-need" }).ok, false);
  assert.equal(parseRetroBody({ needId: NEED_ID, sinceDays: 0 }).ok, false);
  assert.equal(parseRetroBody({ needId: NEED_ID, playerNumber: 1.5 }).ok, false);
});

function authed(body: unknown, token = "c".repeat(40)) {
  return new Request("https://player-pool.net/api/admin/player-alerts/retro", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("POST /api/admin/player-alerts/retro requires the admin bearer token", async () => {
  const token = "d".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = token;
  try {
    const denied = await retroPOST(authed({ needId: NEED_ID }, "nope"));
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("cache-control"), "no-store");
    const body = await denied.json();
    assert.deepEqual(body, { ok: false, error: "Unauthorized" });
    assert.equal(JSON.stringify(body).includes("@"), false);
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
  }
});

test("POST /api/admin/player-alerts/retro dry-run returns counts only", async () => {
  const token = "e".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = token;
  try {
    let seenDryRun: boolean | null = null;
    const response = await handlePlayerAlertRetro(authed({ needId: NEED_ID, confirm: "SEND" }, token), async (input) => {
      seenDryRun = input.dryRun;
      return {
        ok: true,
        dryRun: true,
        needId: input.needId,
        matchedPlayersCount: 2,
        coachWouldReceive: true,
        parentWouldReceive: false,
        email: "coach@example.com",
        childName: "Johnny Smith",
        phone: "317-555-0100",
        county: "Carmel",
        matchedPlayerIds: [PLAYER_ID],
      } as RetroRunResult;
    });
    assert.equal(seenDryRun, true);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.deepEqual(body, {
      ok: true,
      dryRun: true,
      needId: NEED_ID,
      matchedPlayersCount: 2,
      coachWouldReceive: true,
      parentWouldReceive: false,
    });
    const packed = JSON.stringify(body);
    for (const secret of ["@", "Johnny", "317", "Carmel", PLAYER_ID, "example.com"]) {
      assert.equal(packed.includes(secret), false, secret);
    }
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
  }
});

test("POST /api/admin/player-alerts/retro confirmed send returns send counts only", async () => {
  const token = "f".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = token;
  try {
    let seen: { dryRun: boolean; sinceDays: number; playerNumber?: number } | null = null;
    const response = await handlePlayerAlertRetro(
      authed({ needId: NEED_ID, confirm: PLAYER_ALERT_RETRO_CONFIRM, sinceDays: 7, playerNumber: 140 }, token),
      async (input) => {
        seen = { dryRun: input.dryRun, sinceDays: input.sinceDays, playerNumber: input.playerNumber };
        return {
          ok: true,
          dryRun: false,
          needId: input.needId,
          parentSent: 1,
          coachSent: 1,
          email: "parent@example.com",
          coachEmail: "coach@example.com",
          name: "Johnny Smith",
        } as RetroRunResult;
      },
    );
    assert.deepEqual(seen, { dryRun: false, sinceDays: 7, playerNumber: 140 });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.deepEqual(body, { ok: true, dryRun: false, needId: NEED_ID, parentSent: 1, coachSent: 1 });
    const packed = JSON.stringify(body);
    for (const secret of ["@", "Johnny", "example.com", "parentSent1"]) {
      assert.equal(packed.includes(secret), false, secret);
    }
    const bad = await handlePlayerAlertRetro(authed({ confirm: PLAYER_ALERT_RETRO_CONFIRM }, token), async () => {
      throw new Error("runner should not be called");
    });
    assert.equal(bad.status, 400);
    const badBody = await bad.json();
    assert.equal(badBody.ok, false);
    assert.equal(JSON.stringify(badBody).includes("@"), false);
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
  }
});

test("POST /api/admin/player-alerts/retro does not send or leak details when the database is missing", async () => {
  const token = "a".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  const previousDb = process.env.DATABASE_URL;
  process.env.ADMIN_API_TOKEN = token;
  delete process.env.DATABASE_URL;
  try {
    for (const confirm of [undefined, PLAYER_ALERT_RETRO_CONFIRM]) {
      const response = await retroPOST(authed({ needId: NEED_ID, ...(confirm ? { confirm } : {}) }, token));
      assert.equal(response.status, 400);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const body = await response.json();
      assert.deepEqual(body, { ok: false, error: "Database is not configured." });
      assert.equal(JSON.stringify(body).includes("@"), false);
    }
    const junk = await retroPOST(
      new Request("https://player-pool.net/api/admin/player-alerts/retro", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "[]",
      }),
    );
    assert.equal(junk.status, 400);
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
    if (previousDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDb;
  }
});

test("the retro route stays admin-only and reuses the standard alert copy", () => {
  const root = process.cwd();
  const route = readFileSync(path.join(root, "src/app/api/admin/player-alerts/retro/route.ts"), "utf8");
  const lib = readFileSync(path.join(root, "src/lib/player-alert-retro.ts"), "utf8");
  assert.match(route, /adminApiAuthorized/);
  assert.match(route, /Cache-Control": "no-store"/);
  assert.match(route, /toRetroHttpBody/);
  assert.match(lib, /PLAYER_ALERT_RETRO_CONFIRM = "SEND_RETRO_MATCH_ALERTS"/);
  assert.match(lib, /notifyParentsOfOpenNeed/);
  assert.match(lib, /newPlayerAlertCopy/);
  assert.match(lib, /consumeRateLimits/);
  const http = lib.slice(lib.indexOf("export function toRetroHttpBody"), lib.indexOf("function wholeNumber"));
  assert.doesNotMatch(http, /email|phone|county|parentId|childName|publicNumber/);
});
