import assert from "node:assert/strict";
import test from "node:test";
import { PLAYER_AGE_GROUPS } from "@/lib/coach-options";
import {
  PARENT_DRAFT_STORAGE_KEY,
  SCREEN1_LEVELS,
  SCREEN1_PROGRESS,
  SCREEN1_SUBHEAD,
  attributionFromSearch,
  emptyParentDraftScreen1,
  freeSpotsLine,
  mergeAttribution,
  parseParentDraftScreen1,
  readParentDraftScreen1,
  screen1FieldErrors,
  screen1IsComplete,
  statusFromLookingFor,
  teamsNeedPlayersHeadline,
  verifiedFreeSpots,
  withPickupSignupDefaults,
  writeParentDraftScreen1,
} from "@/lib/parent-draft-screen1";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
    removeItem(key: string) {
      delete data[key];
    },
    data,
  };
}

test("Screen 1 headline uses the live open-Needs count and stays honest at zero", () => {
  assert.equal(teamsNeedPlayersHeadline(19), "19 teams need players");
  assert.equal(teamsNeedPlayersHeadline(1), "1 team needs players");
  assert.equal(teamsNeedPlayersHeadline(0), "0 teams need players");
  assert.equal(SCREEN1_SUBHEAD.includes("Player #"), true);
  assert.equal(SCREEN1_SUBHEAD.includes("First 100 players list free"), true);
  assert.equal(SCREEN1_PROGRESS, "Step 1 of 3 · Free · No card");
});

test("age groups stay 8U through 17U and level stays optional with Not sure", () => {
  assert.deepEqual([...PLAYER_AGE_GROUPS], ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U"]);
  assert.equal(SCREEN1_LEVELS.includes("Not sure"), true);
  assert.equal(SCREEN1_LEVELS.includes("Major"), true);
});

test("Cooperstown Screen 1 prefills 12U and July 14–20 guest and accepts 50-state availability", () => {
  const pickup = withPickupSignupDefaults({
    ...emptyParentDraftScreen1(),
    listing: "cooperstown-july14",
  });
  assert.equal(pickup.ageGroup, "12U");
  assert.equal(pickup.lookingFor, "guest");
  const complete = parseParentDraftScreen1({
    listing: "cooperstown-july14",
    ageGroup: "12U",
    state: "CA",
    county: "Los Angeles",
    primaryPosition: "Pitcher",
    lookingFor: "guest",
  });
  assert.equal(screen1IsComplete(complete), true);
  assert.equal(complete.lookingFor, "guest");
  assert.equal(statusFromLookingFor("guest"), "pickup");
  assert.equal(statusFromLookingFor("sub"), "pickup");
  const regularSub = parseParentDraftScreen1({
    listing: "",
    ageGroup: "12U",
    state: "IN",
    county: "Hamilton",
    primaryPosition: "Shortstop",
    lookingFor: "guest",
  });
  assert.equal(regularSub.lookingFor, "");
});

test("required Screen 1 fields gate the card button; also-plays and level do not", () => {
  const empty = emptyParentDraftScreen1();
  assert.deepEqual(Object.keys(screen1FieldErrors(empty)).sort(), [
    "ageGroup",
    "county",
    "lookingFor",
    "primaryPosition",
    "state",
  ]);
  const complete = parseParentDraftScreen1({
    ageGroup: "12U",
    state: "IN",
    county: "Hamilton",
    primaryPosition: "Shortstop",
    lookingFor: "both",
  });
  assert.equal(screen1IsComplete(complete), true);
  assert.equal(complete.alsoPlays.length, 0);
  assert.equal(complete.level, "");
});

test("draft parse drops identity-shaped values, other states, and a primary position from also-plays", () => {
  const parsed = parseParentDraftScreen1({
    ageGroup: "12U",
    state: "CA",
    county: "Hamilton",
    primaryPosition: "Shortstop",
    alsoPlays: ["Shortstop", "Pitcher", "Pitcher", "Coach"],
    lookingFor: "sub",
    level: "Varsity",
    email: "parent@example.com",
    childName: "Alex",
  });
  assert.equal(parsed.state, "");
  assert.equal(parsed.county, "");
  assert.deepEqual(parsed.alsoPlays, ["Pitcher"]);
  assert.equal(parsed.lookingFor, "");
  assert.equal(parsed.level, "");
  assert.equal(parsed.email, "parent@example.com");
  assert.equal("childName" in parsed, false);
});

test("localStorage restore keeps Screen 1 answers and first-touch attribution", () => {
  const storage = memoryStorage();
  const saved = writeParentDraftScreen1(storage, {
    ...emptyParentDraftScreen1(),
    ageGroup: "11U",
    state: "OH",
    county: "Hamilton",
    primaryPosition: "Catcher",
    alsoPlays: ["First base"],
    lookingFor: "fill-in",
    level: "Not sure",
    alsoPlaysSkipped: false,
    levelSkipped: false,
    guardianAgreed: true,
    attribution: { utm_source: "facebook", utm_medium: "paid", ref: "pg" },
  });
  const restored = readParentDraftScreen1(storage);
  assert.equal(restored.ageGroup, "11U");
  assert.equal(restored.county, "Hamilton");
  assert.equal(restored.lookingFor, "fill-in");
  assert.equal(restored.level, "Not sure");
  assert.deepEqual(restored.attribution, saved.attribution);
  assert.equal(storage.data[PARENT_DRAFT_STORAGE_KEY]?.includes("facebook"), true);
});

test("a localStorage draft older than 14 days is discarded", () => {
  const storage = memoryStorage();
  writeParentDraftScreen1(
    storage,
    {
      ...emptyParentDraftScreen1(new Date("2026-12-01T00:00:00.000Z")),
      ageGroup: "12U",
      state: "IN",
      county: "Hamilton",
      primaryPosition: "Shortstop",
      lookingFor: "roster",
      guardianAgreed: true,
    },
    new Date("2026-12-01T00:00:00.000Z"),
  );
  const restored = readParentDraftScreen1(storage, new Date("2026-12-16T00:00:00.000Z"));
  assert.equal(restored.ageGroup, "");
});

test("UTM and referral params are captured and a later empty visit does not wipe them", () => {
  const incoming = attributionFromSearch(
    "?utm_source=bucket-mom&utm_medium=affiliate&utm_campaign=launch-dec13&ref=pg&email=skip@example.com",
  );
  assert.deepEqual(incoming, {
    utm_source: "bucket-mom",
    utm_medium: "affiliate",
    utm_campaign: "launch-dec13",
    ref: "pg",
  });
  assert.deepEqual(mergeAttribution(incoming, { utm_source: "other", utm_content: "story" }), {
    utm_source: "bucket-mom",
    utm_medium: "affiliate",
    utm_campaign: "launch-dec13",
    ref: "pg",
    utm_content: "story",
  });
});

test("a player draft is not saved until the parent confirms they are a guardian", () => {
  const storage = memoryStorage();
  writeParentDraftScreen1(storage, {
    ...emptyParentDraftScreen1(),
    ageGroup: "12U",
    state: "IN",
    county: "Hamilton",
    primaryPosition: "Shortstop",
    lookingFor: "both",
    guardianAgreed: false,
  });
  assert.equal(storage.data[PARENT_DRAFT_STORAGE_KEY], undefined);
  writeParentDraftScreen1(storage, {
    ...emptyParentDraftScreen1(),
    ageGroup: "12U",
    state: "IN",
    county: "Hamilton",
    primaryPosition: "Shortstop",
    lookingFor: "both",
    guardianAgreed: true,
  });
  assert.equal(readParentDraftScreen1(storage).ageGroup, "12U");
});

test("free-spot copy uses a verified count and does not invent 0 from unknown values", () => {
  assert.equal(verifiedFreeSpots(88), 88);
  assert.equal(verifiedFreeSpots(0), 0);
  assert.equal(verifiedFreeSpots(null), null);
  assert.equal(verifiedFreeSpots(undefined), null);
  assert.equal(freeSpotsLine(88), "First 100 players list free for Spring 2027 — 88 free spots left.");
});
