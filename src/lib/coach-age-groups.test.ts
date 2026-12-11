import assert from "node:assert/strict";
import test from "node:test";
import {
  BASEBALL_AGES,
  BOARD_AGE_GROUPS,
  COACH_SIGNUP_AGE_GROUPS,
  boardAgeOptions,
  isLegacyBoardAge,
  playerAgesForBoardAge,
  playerAgeOptions,
  coachProfileAgeOptions,
  searchAgeOptions,
} from "@/lib/coach-options";
import { boardFieldError } from "@/lib/board-rules";
import { parsePlayerForm } from "@/lib/player-rules";
import { parseCoachApplication } from "@/lib/coach-application";

const FULL = ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U", "18U"];
const BOARD = ["8U", "9U", "10U", "11U", "12U", "13U", "14U", "15U", "16U", "17U"];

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

test("Needs Board offers 8U through 17U", () => {
  assert.deepEqual([...BOARD_AGE_GROUPS], BOARD);
  assert.deepEqual([...BASEBALL_AGES], FULL);
  assert.deepEqual(boardAgeOptions(), BOARD);
  assert.deepEqual(boardAgeOptions(null), BOARD);
});

test("coach signup offers 8U-17U plus Multiple, and drops 18U and 13U+", () => {
  assert.deepEqual([...COACH_SIGNUP_AGE_GROUPS], [...BOARD, "Multiple"]);
  assert.equal(signup("15U").agesCoached, undefined);
  assert.equal(signup("17U").agesCoached, undefined);
  assert.match(signup("18U").agesCoached ?? "", /age group/i);
  assert.equal(signup("8U").agesCoached, undefined);
  assert.match(signup("7U").agesCoached ?? "", /age group/i);
  assert.equal(signup("Multiple").agesCoached, undefined);
  assert.match(signup("13U+").agesCoached ?? "", /age group/i);
});

test("a new Needs Board post accepts 8U-17U and rejects 7U, 18U, and older labels", () => {
  for (const age of BOARD) {
    assert.equal(boardErrors(age, boardAgeOptions()).ageGroup, undefined, age);
  }
  for (const age of ["7U", "18U", "19U"]) {
    assert.match(boardErrors(age, boardAgeOptions()).ageGroup ?? "", /age group/i, age);
  }
  assert.match(boardErrors("13U+", boardAgeOptions()).ageGroup ?? "", /age group/i);
  assert.match(boardErrors("Multiple", boardAgeOptions()).ageGroup ?? "", /age group/i);
});

test("editing an older Needs Board post can keep its legacy age label", () => {
  assert.deepEqual(boardAgeOptions("13U+"), [...BOARD, "13U+"]);
  assert.deepEqual(boardAgeOptions("15U"), BOARD);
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

test("parent alerts match 13U-17U for 13U+ and older labels broadly", () => {
  assert.deepEqual(playerAgesForBoardAge("15U"), ["15U"]);
  assert.deepEqual(playerAgesForBoardAge("13U"), ["13U"]);
  assert.deepEqual(playerAgesForBoardAge("13U+"), ["13U", "14U", "15U", "16U", "17U"]);
  assert.deepEqual(playerAgesForBoardAge("Multiple"), FULL);
});

test("player listings offer 8U-17U, and an edited 18U listing keeps its saved age", () => {
  assert.deepEqual(playerAgeOptions(), BOARD);
  assert.deepEqual(playerAgeOptions(null), BOARD);
  assert.deepEqual(playerAgeOptions("12U"), BOARD);
  assert.deepEqual(playerAgeOptions("8U"), BOARD);
  assert.deepEqual(playerAgeOptions("18U"), [...BOARD, "18U"]);
});

test("server validation: new listings are 8U-17U; editing may keep a saved 18U", () => {
  const sports = [{ slug: "baseball", label: "Baseball", ageLabels: FULL, levelLabels: ["AA"], positionLabels: ["Pitcher"] }];
  const check = (ageGroup: string, savedAgeGroup?: string | null) => {
    const data = new FormData();
    data.set("sport", "baseball");
    data.set("ageGroup", ageGroup);
    const result = parsePlayerForm(data, sports, new Date("2026-12-10T12:00:00Z"), { savedAgeGroup });
    return result.ok ? undefined : result.fieldErrors.ageGroup;
  };
  assert.equal(check("8U"), undefined);
  assert.equal(check("9U"), undefined);
  assert.equal(check("17U"), undefined);
  assert.match(check("7U") ?? "", /age group/i);
  assert.match(check("18U") ?? "", /age group/i);
  assert.equal(check("8U", "8U"), undefined);
  assert.equal(check("18U", "18U"), undefined);
  assert.equal(check("12U", "18U"), undefined);
  assert.match(check("7U", "18U") ?? "", /age group/i);
});

test("coach profile and search filters offer 8U-17U, plus saved older ages", () => {
  assert.deepEqual(coachProfileAgeOptions(), BOARD);
  assert.deepEqual(coachProfileAgeOptions(["12U", "18U"]), [...BOARD, "18U"]);
  assert.deepEqual(searchAgeOptions(""), BOARD);
  assert.deepEqual(searchAgeOptions("18U"), [...BOARD, "18U"]);
});
