import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { findCounty } from "@/lib/county-distance";
import {
  coachesForSearchAlert,
  createCoachSearchAlert,
  deleteCoachSearchAlert,
  listCoachSearchAlerts,
  memorySearchAlertRepo,
  neighboringAges,
  searchAlertEmailCopy,
  searchAlertFromFilters,
  searchAlertMatchesPlayer,
  setCoachSearchAlertPaused,
  signSearchAlertUnsubscribe,
  verifySearchAlertUnsubscribe,
  type SearchAlertPlayer,
  type SearchAlertRow,
} from "@/lib/coach-search-alert";
import { emptyFilters } from "@/lib/player-rules";

const NOW = new Date("2026-12-22T16:00:00.000Z");
const SECRET = "test-action-token-secret";

function player(overrides: Partial<SearchAlertPlayer> = {}): SearchAlertPlayer {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    parentId: "parent-1",
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Marion",
    status: "full",
    lookingFor: "roster",
    paused: false,
    adminTest: false,
    deletedAt: null,
    availableWeekends: ["2026-06-20"],
    ...overrides,
  };
}

function alert(overrides: Partial<SearchAlertRow> = {}): SearchAlertRow {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    coachId: "coach-1",
    ageGroup: "12U",
    position: "Pitcher",
    skillLevel: "AAA",
    state: "IN",
    county: "Hamilton",
    radiusMiles: 45,
    weekend: "",
    status: "",
    paused: false,
    lastNotifiedAt: null,
    notifyCount: 0,
    createdAt: NOW,
    ...overrides,
  };
}

test("saved-search alerts can be created, listed, paused, and deleted", async () => {
  const repo = memorySearchAlertRepo();
  const input = searchAlertFromFilters(
    { ...emptyFilters(), ageGroup: "12U", position: "Pitcher", state: "IN", county: "Lake" },
    45,
  );
  const created = await createCoachSearchAlert("coach-1", input, repo);
  assert.equal(created.ok, true);
  const listed = await listCoachSearchAlerts("coach-1", repo);
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.county, "Lake");
  assert.equal(await setCoachSearchAlertPaused("coach-1", listed[0]!.id, true, repo), true);
  assert.equal((await listCoachSearchAlerts("coach-1", repo))[0]?.paused, true);
  assert.equal(await deleteCoachSearchAlert("coach-1", listed[0]!.id, repo), true);
  assert.equal((await listCoachSearchAlerts("coach-1", repo)).length, 0);
});

test("saving the same alert twice does not create a duplicate row", async () => {
  const repo = memorySearchAlertRepo();
  const input = searchAlertFromFilters({ ...emptyFilters(), ageGroup: "13U", state: "IN", county: "Lake" }, 75);
  await createCoachSearchAlert("coach-1", input, repo);
  await createCoachSearchAlert("coach-1", input, repo);
  assert.equal((await listCoachSearchAlerts("coach-1", repo)).length, 1);
});

test("alert matching uses age, Utility both ways, radius, and ignores skill level", () => {
  assert.equal(searchAlertMatchesPlayer(alert(), player()), true);
  assert.equal(searchAlertMatchesPlayer(alert({ ageGroup: "13U" }), player()), false);
  assert.equal(searchAlertMatchesPlayer(alert({ position: "Catcher" }), player()), false);
  assert.equal(searchAlertMatchesPlayer(alert({ position: "Utility" }), player({ positions: ["Catcher"] })), true);
  assert.equal(
    searchAlertMatchesPlayer(alert({ position: "Pitcher" }), player({ positions: ["Utility"] })),
    true,
  );
  assert.equal(searchAlertMatchesPlayer(alert({ skillLevel: "Rec / developing" }), player()), true);
  assert.equal(searchAlertMatchesPlayer(alert({ county: "Cook", state: "IL", radiusMiles: 45 }), player()), false);
  assert.equal(searchAlertMatchesPlayer(alert({ weekend: "2026-06-20" }), player()), true);
  assert.equal(searchAlertMatchesPlayer(alert({ weekend: "2026-06-27" }), player()), false);
  assert.equal(
    coachesForSearchAlert({
      player: player(),
      alerts: [alert({ paused: true })],
      alreadyEmailedCoachIds: new Set(),
    }).length,
    0,
  );
});

test("Hamilton is within 45 miles of Marion and Cook is not", () => {
  const marion = findCounty("IN", "Marion");
  const hamilton = findCounty("IN", "Hamilton");
  const cook = findCounty("IL", "Cook");
  assert.ok(marion && hamilton && cook);
  assert.equal(searchAlertMatchesPlayer(alert({ county: "Hamilton" }), player({ county: "Marion" })), true);
  assert.equal(searchAlertMatchesPlayer(alert({ county: "Marion" }), player({ county: "Cook", state: "IL" })), false);
});

test("multiple matching alerts still select the coach once, and a Need-alert coach is skipped", () => {
  const selected = coachesForSearchAlert({
    player: player(),
    alerts: [alert(), alert({ id: "33333333-3333-4333-8333-333333333333", position: "Utility" })],
    alreadyEmailedCoachIds: new Set(),
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0]?.alertIds.length, 2);
  const deduped = coachesForSearchAlert({
    player: player(),
    alerts: [alert()],
    alreadyEmailedCoachIds: new Set(["coach-1"]),
  });
  assert.equal(deduped.length, 0);
});

test("saved-search email copy has age, position, county, and no Player # or contact details", () => {
  const county = findCounty("IN", "Marion");
  assert.ok(county);
  const copy = searchAlertEmailCopy({
    player: {
      ageGroup: "12U",
      positions: ["Pitcher", "Johnny Smith", "pat@example.com"],
    },
    county,
    poolLink: "https://player-pool.net/coach/search",
    unsubscribeUrl: "https://player-pool.net/search-alert-unsubscribe/token",
  });
  const all = `${copy.subject}\n${copy.text}`;
  assert.match(copy.text, /Age group: 12U/);
  assert.match(copy.text, /Position\(s\): Pitcher/);
  assert.match(copy.text, /Area: Marion Co\., IN/);
  assert.match(copy.text, /Log in to view the pool/);
  for (const secret of ["Johnny", "Smith", "pat@example.com", "Player #", "Carmel", "555-0100"]) {
    assert.ok(!all.includes(secret), `leaked ${secret}`);
  }
});

test("signed one-click unsubscribe tokens verify and reject tampering", () => {
  const previous = process.env.ACTION_TOKEN_SECRET;
  process.env.ACTION_TOKEN_SECRET = SECRET;
  try {
    const token = signSearchAlertUnsubscribe("coach-1", NOW);
    assert.ok(token);
    const verified = verifySearchAlertUnsubscribe(token!, NOW);
    assert.equal(verified.ok, true);
    if (verified.ok) assert.equal(verified.coachId, "coach-1");
    assert.equal(verifySearchAlertUnsubscribe(`${token}x`, NOW).ok, false);
    assert.equal(verifySearchAlertUnsubscribe(token!, new Date(NOW.getTime() + 401 * 24 * 60 * 60 * 1000)).ok, false);
  } finally {
    if (previous === undefined) delete process.env.ACTION_TOKEN_SECRET;
    else process.env.ACTION_TOKEN_SECRET = previous;
  }
});

test("neighboring ages include play-up and play-down", () => {
  assert.deepEqual(neighboringAges("12U"), ["11U", "12U", "13U"]);
  assert.deepEqual(neighboringAges("8U"), ["8U", "9U"]);
});

test("publish path sends saved-search alerts after Need-match emails and the empty search page offers the alert card", () => {
  const notify = readFileSync(path.join(process.cwd(), "src/lib/new-player-alert.ts"), "utf8");
  assert.match(notify, /notifyCoachesOfSearchAlerts\(player\.id, emailedCoachIds\)/);
  const page = readFileSync(path.join(process.cwd(), "src/app/(private)/coach/search/page.tsx"), "utf8");
  assert.match(page, /SearchAlertEmptyCard/);
  assert.match(page, /Alert me when a matching player signs up|SearchAlertEmptyCard/);
  const card = readFileSync(path.join(process.cwd(), "src/components/search-alert-card.tsx"), "utf8");
  assert.match(card, /Alert me when a matching player signs up/);
  assert.match(card, /Within 75 miles/);
  const mail = readFileSync(path.join(process.cwd(), "src/lib/marketplace-mail.ts"), "utf8");
  assert.match(mail, /notifications@player-pool.net/);
  const alertLib = readFileSync(path.join(process.cwd(), "src/lib/coach-search-alert.ts"), "utf8");
  assert.match(alertLib, /sendNotificationsEmail/);
});
