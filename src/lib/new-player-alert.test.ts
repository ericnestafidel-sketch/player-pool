import assert from "node:assert/strict";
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
import { isAlertToken, newPlayerAlertCopy, unsubscribePath } from "@/lib/new-player-alert";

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
  assert.equal(findCounty("KY", "Jefferson"), null);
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
  assert.equal(NEARBY_MILES, 25);
  assert.ok(countiesAreNearby(marion, marion, 0));
  assert.ok(countiesAreNearby(marion, county("IN", "Hamilton")));
  assert.ok(!countiesAreNearby(marion, county("IN", "Allen")));
  assert.ok(!countiesAreNearby(marion, county("OH", "Franklin")));
  // Across the state line: Hamilton OH and Dearborn IN are about 23 miles apart. Lake IN and Cook IL are about 32.
  assert.ok(countiesAreNearby(county("OH", "Hamilton"), county("IN", "Dearborn")));
  assert.ok(!countiesAreNearby(county("IN", "Lake"), county("IL", "Cook")));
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
  assert.equal(subject, "A new player joined Player Pool near you");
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
