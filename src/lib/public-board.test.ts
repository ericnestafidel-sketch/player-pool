import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { parseStateFilter, seasonLabelForDate, toPublicNeed, visibleBoardPosts } from "@/lib/board";
import { boardFieldError, boardNoteError, boardEventError } from "@/lib/board-rules";
import { BOARD_AGE_GROUPS, BASEBALL_LEVELS, BASEBALL_POSITIONS, boardAgeOptions } from "@/lib/coach-options";
import { canonicalCounty, countiesForState } from "@/lib/counties";
import { findTownMention } from "@/lib/town-detect";
import { proxy } from "@/proxy";

function fields(overrides: Partial<Parameters<typeof boardFieldError>[0]> = {}) {
  return boardFieldError({
    teamName: "Storm",
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Boone",
    notes: "",
    ageLabels: boardAgeOptions(),
    levelLabels: [...BASEBALL_LEVELS],
    positionLabels: [...BASEBALL_POSITIONS],
    ...overrides,
  });
}

test("towns and cities in notes are rejected with a county-only message", () => {
  for (const note of [
    "Tournament in Fishers this weekend",
    "Need a catcher near Crawfordsville",
    "Games at Westfield this weekend",
    "Indy area team",
    "Games in Terre Haute and Lafayette",
    "From Fort Wayne",
    "Practice in Lebanon on Tuesdays",
    "tournament in Cincinnati",
    "Games near St. Joseph",
    "Tournament in Saint Joseph",
    "Chicagoland tournament",
    "Mt. Vernon Classic",
    "Carmel's field",
    "Games in Union City",
  ]) {
    assert.match(boardNoteError(note) ?? "", /county only/i, note);
  }
});

test("county names, state names, and ordinary baseball notes are allowed", () => {
  for (const note of [
    "Need a pitcher for a weekend tournament, catching a plus.",
    "Looking for a shortstop for the spring season in Hamilton County.",
    "Boone and Hendricks counties, USSSA tournament",
    "Marion Co. teams welcome",
    "Games across Indiana, Illinois, and Ohio",
    "Tournament in Florida in March",
    "Louisville Slugger bats provided. Wilson gloves not needed.",
    "Perfect Game showcase, two pitchers, one catcher",
    "Sunday doubleheader. Strong arm and good glove a plus.",
    "Must be able to play 2B or SS and hit in the top of the order.",
    "Pickup player for a three-day USSSA event. Need a lefty if possible.",
    "Need a Major level pitcher, travel only.",
    "Players aged 12U to 13U welcome in Central Indiana",
    "We play in the Hoosier State and travel up to two hours.",
    "1-2 openings for the 2027 Spring / Summer season! Competitive AA / AAA environment. (Will play both). ALL POSITIONS WILL BE CONSIDERED, INCLUDING INFIELD! Our own 6 field complex • 7,000+ sqft private indoor facility with 24/7 access (reservation and some walk-in availability). • Professional training staff • Private and small group lessons • 9-10 tournaments (including 1 out of state) Late Winter Indoor Practices start January 15th!",
  ]) {
    assert.equal(boardNoteError(note), null, note);
  }
});

test("town detection catches strong names anywhere and weak names only after a place word", () => {
  assert.equal(findTownMention("Fishers"), "fishers");
  assert.equal(findTownMention("great kid from Normal"), "normal");
  assert.equal(findTownMention("a normal practice schedule"), null);
  assert.equal(findTownMention("union contract"), null);
  assert.equal(findTownMention("in Union"), "union");
  assert.equal(findTownMention("Marion County"), null);
  assert.equal(findTownMention("in Marion"), "marion");
});

test("email, phone, link, school, and name checks still apply to notes", () => {
  assert.match(boardNoteError("Email coach@example.com") ?? "", /email/);
  assert.match(boardNoteError("Call 317-555-1212") ?? "", /phone/);
  assert.match(boardNoteError("See https://example.com") ?? "", /link/);
  assert.match(boardNoteError("Players from Carmel High School welcome") ?? "", /school|town/);
  assert.match(boardNoteError("Ask for John Smith") ?? "", /name/);
  assert.equal(
    boardNoteError("Ask for John Smith"),
    'Notes cannot include a person\'s name ("John Smith"). Try lowercase.',
  );
  assert.match(boardNoteError("coach Mike Davis") ?? "", /name/);
  assert.match(boardNoteError("Jake Miller") ?? "", /name/);
});

test("event names cannot name a town either", () => {
  assert.equal(boardEventError("USSSA Spring Opener"), null);
  assert.match(boardEventError("Fishers Fall Classic") ?? "", /county only/i);
});

test("county must be a real county in the chosen state, chosen from the list", () => {
  assert.equal(fields().county, undefined);
  assert.equal(fields({ county: "Boone County" }).county, undefined);
  assert.equal(fields({ county: "Hamilton", state: "OH" }).county, undefined);
  assert.match(fields({ county: "Fishers" }).county ?? "", /county/i);
  assert.match(fields({ county: "Cook", state: "IN" }).county ?? "", /county/i);
  assert.match(fields({ county: "123 Main Street" }).county ?? "", /county/i);
  assert.equal(canonicalCounty("IN", "st. joseph county"), "St. Joseph");
  assert.ok(countiesForState("IN").includes("Boone"));
  assert.equal(countiesForState("IL").includes("Boone"), true);
  assert.equal(countiesForState("IN").length, 92);
  assert.equal(countiesForState("IL").length, 102);
  assert.equal(countiesForState("OH").length, 88);
});

test("state must be IN, IL, or OH", () => {
  for (const state of ["IN", "IL", "OH"]) assert.equal(fields({ state, county: "Boone" }).state, undefined);
  for (const state of ["KY", "MI", "", "Indiana"]) assert.ok(fields({ state }).state, state);
});

test("an 8U and a 17U Need post, and a 7U or 18U Need is rejected", () => {
  assert.equal(fields({ ageGroup: "17U" }).ageGroup, undefined);
  assert.equal(fields({ ageGroup: "9U" }).ageGroup, undefined);
  assert.match(fields({ ageGroup: "18U" }).ageGroup ?? "", /age group/i);
  assert.equal(fields({ ageGroup: "8U" }).ageGroup, undefined);
  assert.match(fields({ ageGroup: "7U" }).ageGroup ?? "", /age group/i);
  assert.deepEqual([...BOARD_AGE_GROUPS].slice(-1), ["17U"]);
});

test("the public Need has the public fields and nothing else", () => {
  const need = toPublicNeed({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    county: "Boone",
    state: "IN",
    startsOn: "2027-03-06",
    endsOn: "2027-03-07",
    playersNeeded: 2,
    notes: "Need a pitcher for a weekend tournament.",
    // Extra columns that must never come through, even if a caller passes a wider row.
    ...({ id: "x", coachId: "c", teamName: "Storm", eventName: "Secret Open" } as object),
  });
  assert.deepEqual(Object.keys(need).sort(), [
    "ageGroup", "county", "endsOn", "note", "pickupEvent", "playersNeeded", "positions", "season", "skillLevels", "startsOn", "state",
  ]);
  assert.equal(need.season, "Spring 2027");
  assert.equal(need.note, "Need a pitcher for a weekend tournament.");
  assert.equal(need.county, "Boone");
});

test("older Needs: a note with a town is hidden and a non-county location shows the state only", () => {
  const base = {
    ageGroup: "12U", positions: ["Pitcher"], skillLevels: ["AA"], state: "IN",
    startsOn: "2027-03-06", endsOn: "2027-03-07", playersNeeded: 1,
  };
  assert.equal(toPublicNeed({ ...base, county: "Boone", notes: "Tournament in Carmel" }).note, null);
  assert.equal(toPublicNeed({ ...base, county: "Boone", notes: null }).note, null);
  assert.equal(toPublicNeed({ ...base, county: "Carmel", notes: null }).county, null);
});

test("seasons follow the site calendar", () => {
  assert.equal(seasonLabelForDate("2027-03-06"), "Spring 2027");
  assert.equal(seasonLabelForDate("2026-12-12"), "Spring 2027");
  assert.equal(seasonLabelForDate("2027-07-04"), "Summer 2027");
  assert.equal(seasonLabelForDate("2027-09-20"), "Fall 2027");
});

test("a public Need with no skill level keeps an empty list", () => {
  const need = toPublicNeed({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: [],
    county: "Boone",
    state: "IN",
    startsOn: "2027-03-06",
    endsOn: "2027-03-07",
    playersNeeded: 1,
    notes: null,
  });
  assert.deepEqual(need.skillLevels, []);
});

test("Needs with no skill level stay listed when no level filter is selected", () => {
  const posts = [
    { id: "none", state: "IN", skillLevels: [] as string[] },
    { id: "aa", state: "IN", skillLevels: ["AA"] },
    { id: "ohio", state: "OH", skillLevels: [] as string[] },
  ];
  assert.equal(parseStateFilter(undefined), "");
  assert.deepEqual(
    visibleBoardPosts(posts, parseStateFilter(undefined)).map((post) => post.id),
    ["none", "aa", "ohio"],
  );
  assert.deepEqual(
    visibleBoardPosts(posts, parseStateFilter("IN")).map((post) => post.id),
    ["none", "aa"],
  );
  assert.deepEqual(visibleBoardPosts(posts, "OH").map((post) => post.id), ["ohio"]);
});

test("the state filter reads IN, IL, OH, and treats everything else as All", () => {
  assert.equal(parseStateFilter("IN"), "IN");
  assert.equal(parseStateFilter("oh"), "OH");
  assert.equal(parseStateFilter(["IL", "OH"]), "IL");
  for (const value of [undefined, "", "KY", "all", "IN;drop"]) assert.equal(parseStateFilter(value), "");
});

test("signed out: /board is open, but a Need page, posting, and applying send you to sign in", async () => {
  const run = (path: string) => proxy(new NextRequest("https://player-pool.net" + path), {} as never);
  for (const path of ["/board", "/board/", "/board?state=IN"]) {
    const response = await run(path);
    assert.equal(response?.headers.get("location"), null, path);
    assert.equal(response?.headers.get("x-robots-tag"), null, path);
  }
  for (const path of ["/board/new", "/board/6a1c5d0e-0f3a-4a8e-9a39-2f7d7a5f8b11"]) {
    const response = await run(path);
    assert.match(response?.headers.get("location") ?? "", /\/sign-in$/, path);
  }
});
