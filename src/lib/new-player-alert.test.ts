import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { COUNTY_CENTER_DATA } from "@/lib/county-centers-data";
import {
  coachesNearPlayer,
  countiesAreNearby,
  findCounty,
  milesBetween,
  NEARBY_MILES,
  normalizeCountyName,
} from "@/lib/county-distance";
import {
  isAlertToken,
  newPlayerAlertCopy,
  notifyCoachesOfNewPlayer,
  openNeedMatchesPlayer,
  playerCanTriggerNewPlayerAlert,
  positionsOverlap,
  selectCoachesForNewPlayerAlert,
  skillLevelsMatch,
  unsubscribePath,
  type NewPlayerAlertCoach,
  type NewPlayerAlertNeed,
} from "@/lib/new-player-alert";

function county(state: string, name: string) {
  const found = findCounty(state, name);
  assert.ok(found, `${name}, ${state} should resolve`);
  return found;
}

test("the county table covers every Indiana, Illinois, and Ohio county", () => {
  const lines = COUNTY_CENTER_DATA.split("\n").filter(Boolean);
  const count = (state: string) => lines.filter((line) => line.startsWith(`${state}|`)).length;
  assert.equal(count("IN"), 92);
  assert.equal(count("IL"), 102);
  assert.equal(count("OH"), 88);
  for (const line of lines) {
    const [state, name] = line.split("|");
    assert.ok(findCounty(state ?? "", name ?? ""), line);
  }
});

test("county text is matched exactly after light cleanup, never guessed", () => {
  assert.equal(normalizeCountyName(" Marion County "), "marion");
  assert.equal(normalizeCountyName("Marion Co."), "marion");
  assert.equal(findCounty("IN", "marion")?.name, "Marion");
  assert.equal(findCounty("in", "MARION COUNTY")?.name, "Marion");
  assert.equal(findCounty("IN", "St. Joseph")?.name, "St. Joseph");
  assert.equal(findCounty("IN", "Saint Joseph County")?.name, "St. Joseph");
  assert.equal(findCounty("IL", "De Kalb")?.name, "DeKalb");
  assert.equal(findCounty("IN", "La Porte")?.name, "LaPorte");
  assert.equal(findCounty("IN", "Indianapolis"), null);
  assert.equal(findCounty("IN", "Mario"), null);
  assert.equal(findCounty("IN", ""), null);
  assert.equal(findCounty("KY", "Jefferson")?.name, "Jefferson");
  assert.equal(findCounty("ZZ", "Jefferson"), null);
  // Same name, different state, different county.
  assert.notEqual(findCounty("IN", "Lake")?.lat, findCounty("IL", "Lake")?.lat);
});

test("haversine distance between county centers", () => {
  const marion = county("IN", "Marion");
  assert.equal(milesBetween(marion, marion), 0);
  const hamilton = county("IN", "Hamilton");
  const d = milesBetween(marion, hamilton);
  assert.ok(d > 15 && d < 25, `Marion to Hamilton was ${d}`);
  // Indianapolis area to Chicago area is about 150 to 170 miles.
  const cook = county("IL", "Cook");
  const far = milesBetween(marion, cook);
  assert.ok(far > 145 && far < 175, `Marion to Cook was ${far}`);
  assert.equal(milesBetween(marion, hamilton), milesBetween(hamilton, marion));
});

test("same county always matches, nearby matches, far does not", () => {
  const marion = county("IN", "Marion");
  assert.equal(NEARBY_MILES, 45);
  assert.ok(countiesAreNearby(marion, marion, 0));
  assert.ok(countiesAreNearby(marion, county("IN", "Hamilton")));
  assert.ok(!countiesAreNearby(marion, county("IN", "Allen")));
  assert.ok(!countiesAreNearby(marion, county("OH", "Franklin")));
  // Hamilton OH to Dearborn IN is about 23 miles. Lake IN to Cook IL is about 32.
  // Cook IL to Will IL is about 35, inside 45 and outside 25. Cook IL to McHenry IL is about 51.
  assert.ok(milesBetween(county("IL", "Cook"), county("IL", "Will")) > 25);
  assert.ok(countiesAreNearby(county("OH", "Hamilton"), county("IN", "Dearborn")));
  assert.ok(countiesAreNearby(county("IN", "Lake"), county("IL", "Cook")));
  assert.ok(countiesAreNearby(county("IL", "Cook"), county("IL", "Will")));
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Boone")) > 25);
  assert.ok(countiesAreNearby(county("IN", "Marion"), county("IN", "Boone")));
  assert.ok(!countiesAreNearby(county("IL", "Cook"), county("IL", "McHenry")));
});

test("coaches are matched by home-base county and unresolved ones are skipped", () => {
  const player = county("IN", "Marion");
  const coachList = [
    { id: "same", state: "IN", county: "Marion" },
    { id: "near", state: "IN", county: "Hamilton County" },
    { id: "far", state: "IN", county: "Vanderburgh" },
    { id: "town", state: "IN", county: "Carmel" },
    { id: "blank", state: "IN", county: "" },
    { id: "wrongstate", state: "KY", county: "Marion" },
  ];
  assert.deepEqual(
    coachesNearPlayer(player, coachList).map((coach) => coach.id),
    ["same", "near"],
  );
});

const PLAYER = {
  id: "11111111-1111-4111-8111-111111111111",
  ageGroup: "12U",
  positions: ["Pitcher", "Shortstop"],
  skillLevels: ["AA"],
};

function copyFor(player: Parameters<typeof newPlayerAlertCopy>[0]["player"]) {
  return newPlayerAlertCopy({
    player,
    county: county("IN", "Hamilton"),
    playerLink: `https://player-pool.net/players/${PLAYER.id}`,
    unsubscribeUrl: "https://player-pool.net" + unsubscribePath("22222222-2222-4222-8222-222222222222"),
  });
}

test("the alert email says only age, positions, skill level, and county", () => {
  const { subject, text } = copyFor(PLAYER);
  assert.equal(subject, "A new player matches an open Need you posted");
  assert.match(text, new RegExp(`within about ${NEARBY_MILES} miles of an open Need you posted, and they match that Need`));
  assert.doesNotMatch(text, /home base/);
  assert.match(text, /Age group: 12U/);
  assert.match(text, /Position\(s\): Pitcher, Shortstop/);
  assert.match(text, /Skill level: AA/);
  assert.match(text, /Area: Hamilton Co\., IN/);
  assert.match(text, /https:\/\/player-pool\.net\/players\//);
  assert.match(text, /\/unsubscribe\/22222222-2222-4222-8222-222222222222/);
  assert.match(text, /The Player Pool team$/);
  assert.doesNotMatch(text, /Eric/i);
});

test("no name, email, phone, or town can get into the alert email", () => {
  const hostile = {
    ...PLAYER,
    // Fields a caller might pass by mistake are ignored because the copy never reads them.
    name: "Johnny Smith",
    parentName: "Pat Smith",
    email: "pat@example.com",
    phone: "317-555-0100",
    note: "from Carmel, call 317-555-0100",
    town: "Carmel",
    // Free text in the allowed fields is dropped unless it is a known option.
    positions: ["Pitcher", "Johnny Smith", "pat@example.com", "317-555-0100"],
    skillLevels: ["AA", "call me 317-555-0100"],
  } as typeof PLAYER;
  const { subject, text } = copyFor(hostile);
  const all = `${subject}\n${text}`;
  for (const secret of ["Johnny", "Smith", "Pat", "@example.com", "317-555", "555-0100", "Carmel"]) {
    assert.ok(!all.includes(secret), `leaked ${secret}`);
  }
  assert.match(text, /Position\(s\): Pitcher\n/);
  assert.match(text, /Skill level: AA\n/);
  // The only "@" or phone-like number allowed would be in the site links, and there are none.
  assert.doesNotMatch(all, /@/);
  assert.doesNotMatch(all.replace(/https:\/\/\S+/g, ""), /\d{3}[-. ]\d{3,4}/);
  // An age that is not like "12U" is left out entirely.
  const odd = copyFor({ ...PLAYER, ageGroup: "ask for Johnny at 317-555-0100" });
  assert.doesNotMatch(odd.text, /Age group/);
  assert.doesNotMatch(odd.text, /Johnny|317/);
});

test("the area line uses the Census county name, not the text a parent typed", () => {
  const { text } = newPlayerAlertCopy({
    player: PLAYER,
    county: county("IN", "St. Joseph"),
    playerLink: "https://player-pool.net/players/x",
    unsubscribeUrl: "https://player-pool.net/unsubscribe/x",
  });
  assert.match(text, /Area: St\. Joseph Co\., IN/);
});

test("unsubscribe tokens must be UUIDs", () => {
  assert.ok(isAlertToken("22222222-2222-4222-8222-222222222222"));
  assert.ok(!isAlertToken("abc"));
  assert.ok(!isAlertToken("22222222-2222-4222-8222-222222222222; drop table"));
});

test("a player id that is not a UUID sends no email", async () => {
  assert.deepEqual(await notifyCoachesOfNewPlayer("not-a-player"), { sent: 0 });
});

/** Noon in Indiana on this date, so "today" for open-Need dates is 2026-06-15. */
const NOW = new Date("2026-06-15T16:00:00.000Z");

const ALERT_PLAYER = {
  parentId: "parent-1",
  ageGroup: "12U",
  positions: ["Pitcher", "Shortstop"],
  skillLevels: ["AA"],
  state: "IN",
  county: "Marion",
};

function coach(overrides: Partial<NewPlayerAlertCoach> = {}): NewPlayerAlertCoach {
  return {
    coachId: "coach-1",
    state: "IN",
    county: "Marion",
    email: "coach@example.com",
    status: "approved",
    newPlayerAlerts: true,
    blocked: false,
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

function matched(coaches: NewPlayerAlertCoach[], needs: NewPlayerAlertNeed[], player = ALERT_PLAYER) {
  return selectCoachesForNewPlayerAlert({ player, coaches, needs, now: NOW }).map((row) => row.coachId);
}

test("an open Need within 45 miles that matches age, position, and skill emails that coach", () => {
  assert.deepEqual(matched([coach()], [need()]), ["coach-1"]);
  assert.ok(openNeedMatchesPlayer(ALERT_PLAYER, need({ county: "Marion" }), coach(), NOW));
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Hamilton")) <= NEARBY_MILES);
});

test("a Need more than 45 miles away does not email the coach", () => {
  assert.ok(milesBetween(county("IN", "Marion"), county("IN", "Allen")) > NEARBY_MILES);
  assert.deepEqual(matched([coach()], [need({ county: "Allen", state: "IN" })]), []);
  assert.deepEqual(matched([coach()], [need({ county: "Cook", state: "IL" })]), []);
});

test("Utility on a Need or a player matches any position for the coach alert", () => {
  const infield = { ...ALERT_PLAYER, positions: ["Shortstop", "Pitcher"] };
  const utility = { ...ALERT_PLAYER, positions: ["Utility"] };
  const pitcher = { ...ALERT_PLAYER, positions: ["Pitcher"] };
  assert.deepEqual(matched([coach()], [need({ positions: ["Utility"] })], infield), ["coach-1"]);
  assert.deepEqual(matched([coach()], [need({ positions: ["utility"] })], infield), ["coach-1"]);
  assert.deepEqual(matched([coach()], [need({ positions: ["Catcher"] })], utility), ["coach-1"]);
  assert.deepEqual(matched([coach()], [need({ positions: ["Catcher"] })], { ...ALERT_PLAYER, positions: ["UTILITY"] }), ["coach-1"]);
  assert.deepEqual(matched([coach()], [need({ positions: ["Catcher"] })], pitcher), []);
  assert.deepEqual(matched([coach()], [need({ positions: ["Utility"] })], { ...ALERT_PLAYER, positions: [] }), []);
  assert.deepEqual(matched([coach()], [need({ positions: [] })], utility), []);
  assert.deepEqual(matched([coach()], [need({ positions: ["Utility"], skillLevels: ["Major"] })], infield), []);
  assert.equal(positionsOverlap(["Shortstop", "Pitcher"], ["Utility"]), true);
  assert.equal(positionsOverlap(["Utility"], ["Catcher"]), true);
  assert.equal(positionsOverlap(["Pitcher"], ["Catcher"]), false);
  assert.equal(positionsOverlap([], ["Utility"]), false);
  assert.equal(skillLevelsMatch(["AA"], ["Utility"]), false);
  assert.equal(skillLevelsMatch(["Utility"], ["AA"]), false);
  assert.equal(skillLevelsMatch(["AA"], ["AA"]), true);
});

test("a mismatched age group, position, or skill level does not email the coach", () => {
  assert.deepEqual(matched([coach()], [need({ ageGroup: "10U" })]), []);
  assert.deepEqual(matched([coach()], [need({ ageGroup: "13U+" })]), []);
  assert.deepEqual(matched([coach()], [need({ positions: ["Catcher"] })]), []);
  assert.deepEqual(matched([coach()], [need({ positions: [] })]), []);
  assert.deepEqual(matched([coach()], [need({ skillLevels: ["Major"] })]), []);
  assert.deepEqual(matched([coach()], [need({ positions: ["Shortstop"], skillLevels: ["AA", "A"] })]), ["coach-1"]);
});

test("a Need with no skill level does not filter on skill", () => {
  assert.deepEqual(matched([coach()], [need({ skillLevels: [] })]), ["coach-1"]);
  const unspecified = { ...ALERT_PLAYER, skillLevels: [] as string[] };
  assert.deepEqual(matched([coach()], [need({ skillLevels: [] })], unspecified), ["coach-1"]);
  assert.deepEqual(matched([coach()], [need({ skillLevels: ["AA"] })], unspecified), []);
});

test("a closed, hidden, removed, or expired Need does not email the coach", () => {
  assert.deepEqual(matched([coach()], [need({ closedAt: NOW })]), []);
  assert.deepEqual(matched([coach()], [need({ hiddenAt: NOW })]), []);
  assert.deepEqual(matched([coach()], [need({ removedAt: NOW })]), []);
  assert.deepEqual(matched([coach()], [need({ closesOn: "2026-06-14", endsOn: "2026-06-21" })]), []);
  assert.deepEqual(matched([coach()], [need({ closesOn: "2026-06-20", endsOn: "2026-06-14" })]), []);
  assert.deepEqual(matched([coach()], [need({ closesOn: "2026-06-15", endsOn: "2026-06-15" })]), ["coach-1"]);
});

test("a coach with no open Need is not emailed", () => {
  assert.deepEqual(matched([coach()], []), []);
  assert.deepEqual(matched([coach()], [need({ coachId: "someone-else" })]), []);
});

test("several matching Needs for one coach send one recipient", () => {
  const needs = [
    need({ county: "Hamilton" }),
    need({ county: "Marion", positions: ["Shortstop"] }),
    need({ county: "Hamilton", skillLevels: ["AA", "A"] }),
  ];
  assert.deepEqual(matched([coach(), coach()], needs), ["coach-1"]);
  assert.deepEqual(
    matched(
      [coach(), coach({ coachId: "coach-2", email: "other@example.com" })],
      [need(), need({ coachId: "coach-2", county: "Marion" })],
    ),
    ["coach-1", "coach-2"],
  );
});

test("an unresolved Need county falls back to the coach county, and a resolved far county does not", () => {
  assert.deepEqual(matched([coach({ county: "Hamilton" })], [need({ county: "Carmel" })]), ["coach-1"]);
  assert.deepEqual(matched([coach({ county: "Allen" })], [need({ county: "Carmel" })]), []);
  assert.deepEqual(matched([coach({ county: "Marion" })], [need({ county: "Allen" })]), []);
  assert.deepEqual(matched([coach({ county: "Not A County" })], [need({ county: "Carmel" })]), []);
  assert.deepEqual(
    matched([coach()], [need()], { ...ALERT_PLAYER, county: "Indianapolis" }),
    [],
  );
});

test("a blocked coach, a coach who is the parent, and a coach who opted out are not emailed", () => {
  const open = [need()];
  assert.deepEqual(matched([coach({ blocked: true })], open), []);
  assert.deepEqual(matched([coach({ coachId: ALERT_PLAYER.parentId })], [need({ coachId: ALERT_PLAYER.parentId })]), []);
  assert.deepEqual(matched([coach({ newPlayerAlerts: false })], open), []);
  assert.deepEqual(matched([coach({ status: "pending" })], open), []);
  assert.deepEqual(matched([coach({ status: "suspended" })], open), []);
  assert.deepEqual(matched([coach({ email: null })], open), []);
  assert.deepEqual(matched([coach({ email: "" })], open), []);
});

test("only a visible listing can trigger the alert", () => {
  const visible = { adminTest: false, status: "full", paused: false, deletedAt: null };
  assert.equal(playerCanTriggerNewPlayerAlert(visible), true);
  assert.equal(playerCanTriggerNewPlayerAlert({ ...visible, status: "pickup" }), true);
  assert.equal(playerCanTriggerNewPlayerAlert({ ...visible, adminTest: true }), false);
  assert.equal(playerCanTriggerNewPlayerAlert({ ...visible, status: "not" }), false);
  assert.equal(playerCanTriggerNewPlayerAlert({ ...visible, paused: true }), false);
  assert.equal(playerCanTriggerNewPlayerAlert({ ...visible, deletedAt: NOW }), false);
});

test("coach-facing copy and the legal pages describe Need matching, not home base", () => {
  const root = process.cwd();
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  const profile = read("src/app/(private)/coach/profile/page.tsx");
  const coachesPage = read("src/app/(public)/coaches/page.tsx");
  const postPage = read("src/app/(private)/board/new/page.tsx");
  for (const doc of [privacy, terms]) {
    assert.match(doc, new RegExp(`within about ${NEARBY_MILES} miles`));
    assert.match(doc, /open Need/);
    assert.doesNotMatch(doc, /home base/);
    assert.match(doc, /"Utility" on a player listing or a Need matches any position for these alert emails/);
  }
  for (const doc of [profile, coachesPage, postPage]) {
    assert.match(doc, /NEARBY_MILES/);
    assert.match(doc, /open Need/);
    assert.doesNotMatch(doc, /home base/);
  }
  assert.match(privacy, /New player matching a Need/);
  assert.match(privacy, /one email/);
  assert.match(privacy, /never includes a player's name, town, address, email, or phone/);
  assert.match(terms, /More than one matching Need still sends only one email/);
  assert.match(terms, /closed, hidden, removed, or past its close date or end date/);
  assert.match(profile, /matches an open Need you posted/);
  assert.doesNotMatch(privacy.replace(/Coach Eric LLC/g, ""), /\bEric\b|O'Hair/);
  assert.doesNotMatch(terms.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
});
