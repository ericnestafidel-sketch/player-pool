import assert from "node:assert/strict";
import test from "node:test";
import {
  BASEBALL_AGES,
  BOARD_AGE_GROUPS,
  COACH_SIGNUP_AGE_GROUPS,
  boardAgeOptions,
  isLegacyBoardAge,
  playerAgesForBoardAge,
} from "@/lib/coach-options";
import { boardFieldError } from "@/lib/board-rules";
import { parseCoachApplication } from "@/lib/coach-application";

const FULL = ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U", "18U"];

function boardErrors(ageGroup: string, ageLabels: string[]) {
  return boardFieldError({
    teamName: "Storm 15U",
    ageGroup,
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    state: "IN",
    county: "Marion",
    notes: "",
    ageLabels,
    levelLabels: ["Major", "AAA", "AA", "A", "Rec / developing"],
    positionLabels: ["Pitcher", "Catcher"],
  });
}

function signup(agesCoached: string) {
  const data = new FormData();
  const fields: Record<string, string> = {
    fullName: "Jamie Coach",
    teamName: "Indy 15U",
    agesCoached,
    state: "IN",
    county: "Marion",
    websiteUrl: "https://example.com/team",
    eligibility: "on",
    safetyRules: "on",
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return parseCoachApplication(data).fieldErrors;
}

test("Needs Board offers the same 8U-18U ages as player profiles", () => {
  assert.deepEqual([...BOARD_AGE_GROUPS], FULL);
  assert.deepEqual([...BOARD_AGE_GROUPS], [...BASEBALL_AGES]);
  assert.deepEqual(boardAgeOptions(), FULL);
  assert.deepEqual(boardAgeOptions(null), FULL);
});

test("coach signup offers 8U-18U plus Multiple, and drops 13U+", () => {
  assert.deepEqual([...COACH_SIGNUP_AGE_GROUPS], [...FULL, "Multiple"]);
  assert.equal(signup("15U").agesCoached, undefined);
  assert.equal(signup("18U").agesCoached, undefined);
  assert.equal(signup("Multiple").agesCoached, undefined);
  assert.match(signup("13U+").agesCoached ?? "", /age group/i);
});

test("a new Needs Board post accepts 13U-18U and rejects older labels", () => {
  for (const age of ["13U", "14U", "15U", "16U", "17U", "18U"]) {
    assert.equal(boardErrors(age, boardAgeOptions()).ageGroup, undefined, age);
  }
  assert.match(boardErrors("13U+", boardAgeOptions()).ageGroup ?? "", /age group/i);
  assert.match(boardErrors("Multiple", boardAgeOptions()).ageGroup ?? "", /age group/i);
});

test("editing an older Needs Board post can keep its legacy age label", () => {
  assert.deepEqual(boardAgeOptions("13U+"), [...FULL, "13U+"]);
  assert.deepEqual(boardAgeOptions("15U"), FULL);
  assert.equal(boardErrors("13U+", boardAgeOptions("13U+")).ageGroup, undefined);
  assert.equal(boardErrors("Multiple", boardAgeOptions("Multiple")).ageGroup, undefined);
  // A legacy label from a different post is still not accepted.
  assert.match(boardErrors("Multiple", boardAgeOptions("13U+")).ageGroup ?? "", /age group/i);
  // The coach can switch the old post to a specific age.
  assert.equal(boardErrors("15U", boardAgeOptions("13U+")).ageGroup, undefined);
  assert.equal(isLegacyBoardAge("13U+"), true);
  assert.equal(isLegacyBoardAge("15U"), false);
  assert.equal(isLegacyBoardAge(""), false);
});

test("parent alerts match 13U-18U posts exactly and older labels broadly", () => {
  assert.deepEqual(playerAgesForBoardAge("15U"), ["15U"]);
  assert.deepEqual(playerAgesForBoardAge("13U"), ["13U"]);
  assert.deepEqual(playerAgesForBoardAge("13U+"), ["13U", "14U", "15U", "16U", "17U", "18U"]);
  assert.deepEqual(playerAgesForBoardAge("Multiple"), FULL);
});
