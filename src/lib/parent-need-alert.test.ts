import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { findCounty, milesBetween, NEARBY_MILES } from "@/lib/county-distance";
import { LEGAL_VERSION } from "@/lib/legal";
import { POST as catchupPOST } from "@/app/api/admin/need-alerts/catchup/route";
import {
  decideParentNeedAlerts,
  decideParentNeedCatchup,
  needVisibleOnBoard,
  notifyParentOfMatchingOpenNeeds,
  notifyParentsOfOpenNeed,
  parentNeedAlertCopy,
  parentNeedAlertOnTransition,
  playerVisibleForNeedAlert,
  selectNeedsForNewPlayerParentAlert,
  PARENT_NEED_ALERT_SUBJECT,
  PARENT_NEED_CATCHUP_CONFIRM,
  parentNeedCatchupTargetsMatch,
  type ParentNeedCandidate,
  type ParentNeedPlayer,
} from "@/lib/parent-need-alert";
import { type NewPlayerAlertNeed } from "@/lib/new-player-alert";

/** Noon in Indiana on this date, so "today" for open-Need dates is 2026-06-15. */
const NOW = new Date("2026-06-15T16:00:00.000Z");
const POST = "11111111-1111-4111-8111-111111111111";
const TOKEN = "22222222-2222-4222-8222-222222222222";

function county(state: string, name: string) {
  const found = findCounty(state, name);
  assert.ok(found, `${name}, ${state} should resolve`);
  return found;
}

function player(overrides: Partial<ParentNeedPlayer> = {}): ParentNeedPlayer {
  return {
    parentId: "parent-1",
    ageGroup: "12U",
    positions: ["Pitcher", "Shortstop"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Marion",
    adminTest: false,
    paused: false,
    deletedAt: null,
    ...overrides,
  };
}

function parent(overrides: Partial<ParentNeedCandidate> = {}): ParentNeedCandidate {
  return {
    parentId: "parent-1",
    email: "parent@example.com",
    needAlerts: true,
    alreadySent: false,
    ...overrides,
  };
}

function need(overrides: Partial<NewPlayerAlertNeed> = {}): NewPlayerAlertNeed {
  return {
    coachId: "coach-1",
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Hamilton",
    closedAt: null,
    hiddenAt: null,
    removedAt: null,
    closesOn: "2026-06-20",
    endsOn: "2026-06-21",
    ...overrides,
  };
}

const coach = { userId: "coach-1", state: "IN", county: "Marion", status: "approved" };

function decisions(
  players: ParentNeedPlayer[],
  parents: ParentNeedCandidate[] = [parent()],
  openNeed: NewPlayerAlertNeed = need(),
  home = coach,
) {
  return decideParentNeedAlerts({ need: openNeed, coach: home, players, parents, now: NOW });
}

test("an open Need within 45 miles that matches age, position, and skill emails that parent", () => {
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Hamilton")) <= NEARBY_MILES);
  assert.equal(NEARBY_MILES, 45);
  const rows = decisions([player()]);
  assert.deepEqual(rows, [{ parentId: "parent-1", deliver: true }]);
  assert.ok(needVisibleOnBoard({ ...need(), coachStatus: "approved" }, NOW));
});

test("a Need more than 45 miles away does not email the parent", () => {
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Allen")) > NEARBY_MILES);
  assert.deepEqual(decisions([player()], [parent()], need({ county: "Allen", state: "IN" })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ county: "Cook", state: "IL" })), []);
});

test("Utility on a Need or a player matches any position for the parent alert", () => {
  const infield = player({ positions: ["Shortstop", "Pitcher"] });
  const utility = player({ positions: ["Utility"] });
  const pitcher = player({ positions: ["Pitcher"] });
  const hit = [{ parentId: "parent-1", deliver: true }];
  assert.deepEqual(decisions([infield], [parent()], need({ positions: ["Utility"] })), hit);
  assert.deepEqual(decisions([infield], [parent()], need({ positions: [" utility "] })), hit);
  assert.deepEqual(decisions([utility], [parent()], need({ positions: ["Catcher"] })), hit);
  assert.deepEqual(decisions([player({ positions: ["UTILITY"] })], [parent()], need({ positions: ["Catcher"] })), hit);
  assert.deepEqual(decisions([pitcher], [parent()], need({ positions: ["Catcher"] })), []);
  assert.deepEqual(decisions([player({ positions: [] })], [parent()], need({ positions: ["Utility"] })), []);
  assert.deepEqual(decisions([utility], [parent()], need({ positions: [] })), []);
  assert.deepEqual(decisions([infield], [parent()], need({ positions: ["Utility"], skillLevels: ["Major"] })), []);
});

test("a mismatched age group, position, or skill level does not email the parent", () => {
  assert.deepEqual(decisions([player()], [parent()], need({ ageGroup: "10U" })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ positions: ["Catcher"] })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ skillLevels: ["Major"] })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ positions: ["Shortstop"], skillLevels: [] })), [
    { parentId: "parent-1", deliver: true },
  ]);
});

test("a Need with no skill level matches on age group, position, and distance", () => {
  assert.deepEqual(decisions([player({ skillLevels: [] })], [parent()], need({ skillLevels: [] })), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(decisions([player({ skillLevels: ["Major"] })], [parent()], need({ skillLevels: [] })), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(decisions([player({ skillLevels: ["AA", "A"] })], [parent()], need({ skillLevels: ["", "  "] })), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(decisions([player()], [parent()], need({ skillLevels: [], ageGroup: "10U" })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ skillLevels: [], positions: ["Catcher"] })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ skillLevels: [], county: "Allen", state: "IN" })), []);
  assert.deepEqual(decisions([player({ skillLevels: [] })], [parent()], need({ skillLevels: ["AA"] })), []);
});

test("the same county matches, and an unresolved Need county falls back to the coach county", () => {
  assert.deepEqual(decisions([player()], [parent()], need({ county: "Marion" })), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(
    decisions([player()], [parent()], need({ county: "Carmel" }), { ...coach, county: "Marion" }),
    [{ parentId: "parent-1", deliver: true }],
  );
  assert.deepEqual(
    decisions([player()], [parent()], need({ county: "Carmel" }), { ...coach, county: "Allen" }),
    [],
  );
});

test("a closed, hidden, removed, expired, or unapproved Need does not email", () => {
  assert.deepEqual(decisions([player()], [parent()], need({ closedAt: NOW })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ hiddenAt: NOW })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ removedAt: NOW })), []);
  assert.deepEqual(decisions([player()], [parent()], need({ closesOn: "2026-06-14" })), []);
  assert.deepEqual(decisions([player()], [parent(), parent({ parentId: "parent-2" })], need(), { ...coach, status: "pending" }), []);
  assert.equal(needVisibleOnBoard({ ...need(), coachStatus: "suspended" }, NOW), false);
});

test("several matching players on one parent still produce one email", () => {
  const rows = decisions([
    player(),
    player({ positions: ["Shortstop"], skillLevels: ["A"] }),
    player({ parentId: "parent-2", county: "Hamilton" }),
  ], [parent(), parent({ parentId: "parent-2", email: "other@example.com" })]);
  assert.deepEqual(rows, [
    { parentId: "parent-1", deliver: true },
    { parentId: "parent-2", deliver: true },
  ]);
});

test("an opted-out parent is recorded but not emailed", () => {
  assert.deepEqual(decisions([player()], [parent({ needAlerts: false })]), [
    { parentId: "parent-1", deliver: false },
  ]);
  assert.deepEqual(decisions([player()], [parent({ email: null })]), [
    { parentId: "parent-1", deliver: false },
  ]);
  assert.deepEqual(decisions([player()], [parent({ email: "  " })]), [
    { parentId: "parent-1", deliver: false },
  ]);
});

test("a parent already emailed for this Need is not selected again", () => {
  assert.deepEqual(decisions([player(), player({ positions: ["Shortstop"] })], [parent({ alreadySent: true })]), []);
  const first = decisions([player()]);
  assert.equal(first[0]?.deliver, true);
  assert.deepEqual(decisions([player()], [parent({ alreadySent: true })]), []);
});

test("TEST profiles, paused profiles, and profiles pending purge are skipped", () => {
  const visible = { adminTest: false, paused: false, deletedAt: null };
  assert.equal(playerVisibleForNeedAlert(visible), true);
  assert.equal(playerVisibleForNeedAlert({ ...visible, adminTest: true }), false);
  assert.equal(playerVisibleForNeedAlert({ ...visible, paused: true }), false);
  assert.equal(playerVisibleForNeedAlert({ ...visible, deletedAt: NOW }), false);
  assert.equal(playerVisibleForNeedAlert({ ...visible, listingOpen: false }), false);
  assert.deepEqual(decisions([player({ adminTest: true })]), []);
  assert.deepEqual(decisions([player({ paused: true })]), []);
  assert.deepEqual(decisions([player({ deletedAt: NOW })]), []);
  assert.deepEqual(decisions([player({ listingOpen: false })]), []);
  assert.deepEqual(decisions([player({ adminTest: true }), player()]), [{ parentId: "parent-1", deliver: true }]);
});

test("the coach who posted the Need is not emailed as a parent", () => {
  assert.deepEqual(
    decisions([player({ parentId: "coach-1" })], [parent({ parentId: "coach-1" })]),
    [],
  );
});

function catchup(
  players: ParentNeedPlayer[],
  parents: ParentNeedCandidate[] = [parent()],
  openNeed: NewPlayerAlertNeed = need(),
  home = coach,
) {
  return decideParentNeedCatchup({ need: openNeed, coach: home, players, parents, now: NOW });
}

test("the catch-up matches age group and 45 miles, and ignores position and skill", () => {
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Hamilton")) <= NEARBY_MILES);
  assert.deepEqual(catchup([player({ positions: ["Catcher"], skillLevels: ["Major"] })]), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(catchup([player({ positions: [], skillLevels: [] })]), [
    { parentId: "parent-1", deliver: true },
  ]);
  assert.deepEqual(decisions([player({ positions: ["Catcher"], skillLevels: ["Major"] })]), []);
});

test("the catch-up still requires the age group and the 45-mile radius", () => {
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Allen")) > NEARBY_MILES);
  assert.deepEqual(catchup([player()], [parent()], need({ ageGroup: "10U" })), []);
  assert.deepEqual(catchup([player()], [parent()], need({ county: "Allen", state: "IN" })), []);
  assert.deepEqual(catchup([player()], [parent()], need({ county: "Cook", state: "IL" })), []);
  assert.deepEqual(catchup([player({ county: "Not A County" })]), []);
  assert.deepEqual(catchup([player()], [parent()], need({ county: "Carmel" }), { ...coach, county: "Marion" }), [
    { parentId: "parent-1", deliver: true },
  ]);
});

test("the catch-up skips TEST, paused, and purged profiles, and sends one email per parent", () => {
  assert.deepEqual(catchup([player({ adminTest: true })]), []);
  assert.deepEqual(catchup([player({ paused: true })]), []);
  assert.deepEqual(catchup([player({ deletedAt: NOW })]), []);
  assert.deepEqual(catchup([player({ listingOpen: false })]), []);
  assert.deepEqual(
    catchup(
      [player({ positions: ["Catcher"] }), player({ positions: ["First Base"] })],
      [parent()],
    ),
    [{ parentId: "parent-1", deliver: true }],
  );
  assert.deepEqual(catchup([player({ parentId: "coach-1" })], [parent({ parentId: "coach-1" })]), []);
  assert.deepEqual(catchup([player()], [parent({ needAlerts: false })]), [
    { parentId: "parent-1", deliver: false },
  ]);
  assert.deepEqual(catchup([player()], [parent({ alreadySent: true })]), []);
  assert.deepEqual(catchup([player()], [parent()], need({ closedAt: NOW })), []);
  assert.deepEqual(catchup([player()], [parent()], need(), { ...coach, status: "pending" }), []);
});

test("the one-time catch-up sends only for the three named open Needs", () => {
  const expected = [
    { id: "6c541912-0751-4303-b829-6440231da777", ageGroup: "9U", positions: ["Utility"], state: "IL", county: "Cook" },
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ageGroup: "14U", positions: ["Pitcher", "Utility"], state: "OH", county: "Sandusky County" },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ageGroup: "10U", positions: ["Catcher"], state: "IN", county: "Montgomery" },
  ];
  assert.equal(parentNeedCatchupTargetsMatch(expected), true);
  assert.equal(parentNeedCatchupTargetsMatch(expected.slice(0, 2)), false);
  assert.equal(
    parentNeedCatchupTargetsMatch([
      ...expected,
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", ageGroup: "12U", positions: ["Pitcher"], state: "IN", county: "Marion" },
    ]),
    false,
  );
  assert.equal(
    parentNeedCatchupTargetsMatch(expected.map((need) => (need.ageGroup === "14U" ? { ...need, positions: ["Pitcher"] } : need))),
    false,
  );
  assert.equal(
    parentNeedCatchupTargetsMatch(expected.map((need) => (need.id.startsWith("6c54") ? { ...need, county: "DuPage" } : need))),
    false,
  );
});

test("reassign emails only when the Need was not already on the board", () => {
  assert.equal(parentNeedAlertOnTransition(false, true), true);
  assert.equal(parentNeedAlertOnTransition(true, true), false);
  assert.equal(parentNeedAlertOnTransition(false, false), false);
  assert.equal(parentNeedAlertOnTransition(true, false), false);
});

test("a post id that is not a UUID sends no email", async () => {
  assert.deepEqual(await notifyParentsOfOpenNeed("not-a-need"), { sent: 0 });
});

test("the parent email shows only board fields and the required phrase", () => {
  const { subject, text } = parentNeedAlertCopy({
    ageGroup: "12U",
    positions: ["Pitcher", "Shortstop"],
    skillLevels: ["AA"],
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
    county: county("IN", "Hamilton"),
    needLink: `https://player-pool.net/board/${POST}`,
    unsubscribeUrl: `https://player-pool.net/unsubscribe/${TOKEN}`,
  });
  assert.equal(subject, PARENT_NEED_ALERT_SUBJECT);
  assert.match(text, /matches your player's age group and position/);
  assert.match(text, new RegExp(`within about ${NEARBY_MILES} miles`));
  assert.match(text, /Age group: 12U/);
  assert.match(text, /Position\(s\): Pitcher, Shortstop/);
  assert.match(text, /Skill level: AA/);
  assert.match(text, /Dates: June 20, 2026 – June 21, 2026/);
  assert.match(text, /Area: Hamilton Co\., IN/);
  assert.match(text, new RegExp(`/board/${POST}`));
  assert.match(text, new RegExp(`/unsubscribe/${TOKEN}`));
  assert.match(text, /The Player Pool team$/);
  assert.doesNotMatch(text, /home base/);
  const noSkill = parentNeedAlertCopy({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: [],
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
    county: null,
    needLink: `https://player-pool.net/board/${POST}`,
    unsubscribeUrl: `https://player-pool.net/unsubscribe/${TOKEN}`,
  });
  assert.doesNotMatch(noSkill.text, /Skill level/);
  assert.doesNotMatch(noSkill.text, /Area:/);
  assert.doesNotMatch(noSkill.text, /,\s*,/);
  const blanks = parentNeedAlertCopy({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["", "  "],
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
    county: county("IN", "Hamilton"),
    needLink: `https://player-pool.net/board/${POST}`,
    unsubscribeUrl: `https://player-pool.net/unsubscribe/${TOKEN}`,
  });
  assert.doesNotMatch(blanks.text, /Skill level/);
  assert.match(blanks.text, /Position\(s\): Pitcher\nDates:/);
});

test("no child name, player detail, coach email, or phone can get into the parent email", () => {
  const hostile = {
    ageGroup: "ask for Johnny at 317-555-0100",
    positions: ["Pitcher", "Johnny Smith", "coach@example.com", "317-555-0199"],
    skillLevels: ["AA", "call 317-555-0100"],
    startsOn: "Carmel 317-555-0100",
    endsOn: "not-a-date",
    county: { state: "IN", name: "Carmel call 317-555-0100", lat: 0, lng: 0 },
    needLink: "https://evil.example/board/x?email=coach@example.com",
    unsubscribeUrl: "http://player-pool.net/unsubscribe/not-a-token",
    childName: "Johnny Smith",
    email: "coach@example.com",
    phone: "317-555-0199",
    teamName: "Indiana Bulls",
    town: "Carmel",
  } as Parameters<typeof parentNeedAlertCopy>[0];
  const { subject, text } = parentNeedAlertCopy(hostile);
  const all = `${subject}\n${text}`;
  for (const secret of ["Johnny", "Smith", "Carmel", "Bulls", "coach@example.com", "317-555", "555-0100", "555-0199"]) {
    assert.ok(!all.includes(secret), `leaked ${secret}`);
  }
  assert.match(text, /Position\(s\): Pitcher\n/);
  assert.match(text, /Skill level: AA\n/);
  assert.doesNotMatch(text, /Age group/);
  assert.doesNotMatch(text, /Dates:/);
  assert.doesNotMatch(text, /Area:/);
  assert.doesNotMatch(all, /@/);
  assert.doesNotMatch(all, /https?:\/\//);
});

test("parent Need alerts are wired to create, approval, admin post, and reassign, with a sent-log", () => {
  const root = process.cwd();
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const board = read("src/lib/board.ts");
  const behalf = read("src/lib/on-behalf-need.ts");
  const accounts = read("src/lib/accounts.ts");
  const route = read("src/app/api/admin/needs/route.ts");
  const alert = read("src/lib/parent-need-alert.ts");
  const schema = read("src/db/schema.ts");
  const migration = read("drizzle/0023_parent_need_alerts.sql");
  const page = read("src/app/(private)/parent/page.tsx");
  const unsub = read("src/app/unsubscribe/[token]/route.ts");
  const playerActions = read("src/app/(private)/parent/player/actions.ts");
  assert.match(board, /notifyParentsOfOpenNeed\(created\.id\)/);
  assert.equal((board.match(/notifyParentsOfOpenNeed\(/g) ?? []).length, 1);
  assert.match(behalf, /parentNeedAlertOnTransition/);
  assert.match(behalf, /notifyParentsOfOpenNeed\(needId\)/);
  assert.match(accounts, /notifyParentsOfCoachNeeds/);
  assert.match(route, /postNeedOnBehalf/);
  assert.match(route, /export async function PATCH/);
  assert.doesNotMatch(route, /notifyParentsOfOpenNeed/);
  const editAt = behalf.indexOf("Updates only the fields in the patch");
  assert.ok(editAt > 0);
  const edit = behalf.slice(editAt);
  assert.doesNotMatch(edit, /notifyParentsOfOpenNeed|noteReferralNeedPosted|deliverNeedPostedConfirmation|writeReferralAudit/);
  assert.match(edit, /posted_by_admin_at/);
  assert.match(alert, /onConflictDoNothing/);
  assert.match(read("drizzle/0010_need_alerts.sql"), /need_alerts_parent_post_unique/);
  assert.match(schema, /needAlerts: boolean\("need_alerts"\)\.notNull\(\)\.default\(true\)/);
  assert.match(migration, /need_alerts" boolean DEFAULT true NOT NULL/);
  assert.match(migration, /parents_alert_token_unique/);
  assert.match(page, /updateParentNeedAlerts/);
  assert.match(page, /NEARBY_MILES/);
  assert.match(playerActions, /notifyParentOfMatchingOpenNeeds\(newPlayerId\)/);
  assert.match(playerActions, /notifyCoachesOfNewPlayer\(newPlayerId\)/);
  assert.match(alert, /export async function notifyParentOfMatchingOpenNeeds/);
  assert.match(alert, /selectNeedsForNewPlayerParentAlert/);
  assert.match(unsub, /unsubscribeParentNeedAlertsByToken/);
  assert.equal(LEGAL_VERSION, "2026-12-24");
  const standard = alert.slice(
    alert.indexOf("export function decideParentNeedAlerts"),
    alert.indexOf("export function catchupNeedMatchesPlayer"),
  );
  assert.match(standard, /openNeedMatchesPlayer/);
  assert.doesNotMatch(standard, /catchupNeedMatchesPlayer/);
  assert.doesNotMatch(board, /runParentNeedCatchup|decideParentNeedCatchup/);
  assert.doesNotMatch(behalf, /runParentNeedCatchup|decideParentNeedCatchup/);
  const catchupRoute = read("src/app/api/admin/need-alerts/catchup/route.ts");
  assert.match(catchupRoute, /adminApiAuthorized/);
  assert.match(catchupRoute, /runParentNeedCatchup/);
  assert.match(catchupRoute, /dryRun !== false/);
  assert.match(alert, /parentNeedAlertCopy\(/);
  assert.match(alert, /onConflictDoNothing/);
});

test("the catch-up route refuses a send that is not confirmed", async () => {
  const token = "c".repeat(40);
  const before = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = token;
  try {
    const denied = await catchupPOST(
      new Request("https://player-pool.net/api/admin/need-alerts/catchup", { method: "POST", body: "{}" }),
    );
    assert.equal(denied.status, 401);
    const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
    const unconfirmed = await catchupPOST(
      new Request("https://player-pool.net/api/admin/need-alerts/catchup", {
        method: "POST",
        headers,
        body: JSON.stringify({ dryRun: false, ids: [POST] }),
      }),
    );
    assert.equal(unconfirmed.status, 400);
    const noIds = await catchupPOST(
      new Request("https://player-pool.net/api/admin/need-alerts/catchup", {
        method: "POST",
        headers,
        body: JSON.stringify({ dryRun: false, confirm: PARENT_NEED_CATCHUP_CONFIRM }),
      }),
    );
    assert.equal(noIds.status, 400);
    const badJson = await catchupPOST(
      new Request("https://player-pool.net/api/admin/need-alerts/catchup", {
        method: "POST",
        headers,
        body: "[]",
      }),
    );
    assert.equal(badJson.status, 400);
  } finally {
    if (before === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = before;
  }
});

test("privacy and terms describe parent Need-match emails and the opt-out", () => {
  const root = process.cwd();
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /matches your player's age group and position/);
    assert.match(doc, new RegExp(`within about ${NEARBY_MILES} miles`));
    assert.match(doc, /one-click unsubscribe/);
    assert.match(doc, /on by default/);
    assert.match(doc, /pending purge/);
    assert.match(doc, /does not name the child/);
    assert.match(doc, /"Utility" on a player listing or a Need matches any position for these alert emails/);
    assert.doesNotMatch(doc, /home base/);
    assert.doesNotMatch(doc.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
  }
  assert.match(privacy, /\*\*Last updated December 24, 2026\*\*/);
  assert.match(terms, /\*\*Last updated December 24, 2026\*\*/);
  assert.match(privacy, /turn off Need-match emails/);
  assert.match(privacy, /an optional skill level/);
  assert.match(terms, /an optional USSSA level/);
  assert.match(terms, /on skill level when the Need lists one/);
  assert.match(privacy, /creates a player listing that matches an existing open Need/);
  assert.match(terms, /creates a player listing that matches an existing open Need/);
});

const COOK_NEED = "33333333-3333-4333-8333-333333333333";
const WILL_FAR_NEED = "44444444-4444-4444-8444-444444444444";

function listedNeed(
  id: string,
  overrides: Partial<NewPlayerAlertNeed> = {},
  alreadySent = false,
  home = coach,
) {
  return {
    id,
    need: need(overrides),
    coach: home,
    alreadySent,
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
  };
}

test("notifyParentOfMatchingOpenNeeds matches an open Need, including Cook to Will at 45 miles", () => {
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "Will")) > 25);
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "Will")) <= NEARBY_MILES);
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "McHenry")) > NEARBY_MILES);
  const willPlayer = player({ state: "IL", county: "Will" });
  const cookCoach = { ...coach, state: "IL", county: "Cook" };
  const rows = selectNeedsForNewPlayerParentAlert({
    player: willPlayer,
    parent: parent(),
    needs: [
      listedNeed(COOK_NEED, { state: "IL", county: "Cook", skillLevels: [] }, false, cookCoach),
      listedNeed(WILL_FAR_NEED, { state: "IL", county: "McHenry", skillLevels: [] }, false, cookCoach),
    ],
    now: NOW,
  });
  assert.deepEqual(rows, [{ postId: COOK_NEED, deliver: true }]);
});

test("notifyParentOfMatchingOpenNeeds skips a sent Need, an opted-out parent, a skill miss, and hidden or TEST listings", () => {
  const cookCoach = { ...coach, state: "IL", county: "Cook" };
  const open = listedNeed(COOK_NEED, { state: "IL", county: "Cook" }, false, cookCoach);
  const willPlayer = player({ state: "IL", county: "Will", skillLevels: ["AA"] });
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent(),
      needs: [{ ...open, alreadySent: true }],
      now: NOW,
    }),
    [],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent({ needAlerts: false }),
      needs: [open],
      now: NOW,
    }),
    [{ postId: COOK_NEED, deliver: false }],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent({ email: null }),
      needs: [open],
      now: NOW,
    }),
    [{ postId: COOK_NEED, deliver: false }],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent(),
      needs: [listedNeed(COOK_NEED, { state: "IL", county: "Cook", skillLevels: [] }, false, cookCoach)],
      now: NOW,
    }),
    [{ postId: COOK_NEED, deliver: true }],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent(),
      needs: [listedNeed(COOK_NEED, { state: "IL", county: "Cook", skillLevels: ["Major"] }, false, cookCoach)],
      now: NOW,
    }),
    [],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: player({ state: "IL", county: "Will", adminTest: true }),
      parent: parent(),
      needs: [open],
      now: NOW,
    }),
    [],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: player({ state: "IL", county: "Will", paused: true }),
      parent: parent(),
      needs: [open],
      now: NOW,
    }),
    [],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: player({ state: "IL", county: "Will", listingOpen: false }),
      parent: parent(),
      needs: [open],
      now: NOW,
    }),
    [],
  );
  assert.deepEqual(
    selectNeedsForNewPlayerParentAlert({
      player: willPlayer,
      parent: parent(),
      needs: [listedNeed(COOK_NEED, { state: "IL", county: "Cook", hiddenAt: NOW }, false, cookCoach)],
      now: NOW,
    }),
    [],
  );
});

test("notifyParentOfMatchingOpenNeeds keeps the parent email free of names and contact details", () => {
  const cookCoach = { ...coach, state: "IL", county: "Cook" };
  const decisions = selectNeedsForNewPlayerParentAlert({
    player: player({
      state: "IL",
      county: "Will",
      // Extra fields a caller might attach are not part of the decision.
    }),
    parent: parent({ email: "parent@example.com" }),
    needs: [listedNeed(COOK_NEED, { state: "IL", county: "Cook", skillLevels: ["AA"] }, false, cookCoach)],
    now: NOW,
  });
  const packed = JSON.stringify(decisions);
  assert.equal(packed.includes("@"), false);
  assert.equal(packed.includes("parent"), false);
  assert.deepEqual(Object.keys(decisions[0] ?? {}).sort(), ["deliver", "postId"]);
  const copy = parentNeedAlertCopy({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    startsOn: "2026-06-20",
    endsOn: "2026-06-21",
    county: county("IL", "Cook"),
    needLink: `https://player-pool.net/board/${COOK_NEED}`,
    unsubscribeUrl: `https://player-pool.net/unsubscribe/${TOKEN}`,
  });
  const text = `${copy.subject}\n${copy.text}`;
  for (const secret of ["Johnny", "Smith", "parent@example.com", "coach@example.com", "317-555", "Carmel", "Bulls"]) {
    assert.equal(text.includes(secret), false, secret);
  }
  assert.match(text, /Area: Cook Co\., IL/);
  assert.match(text, /does not show a coach's or team's email or phone/);
});

test("notifyParentOfMatchingOpenNeeds never throws when it cannot send", async () => {
  assert.deepEqual(await notifyParentOfMatchingOpenNeeds("not-a-player"), { sent: 0 });
  assert.deepEqual(await notifyParentOfMatchingOpenNeeds(COOK_NEED), { sent: 0 });
});
