import assert from "node:assert/strict";
import test from "node:test";
import {
  heardAboutLabel,
  normalizeHeardAbout,
  normalizeSignupSource,
  signupSourceLabel,
} from "@/lib/signup-source";

test("only allowlisted source codes are kept", () => {
  assert.equal(normalizeSignupSource("pg"), "pg");
  assert.equal(normalizeSignupSource(" PG "), "pg");
  assert.equal(normalizeSignupSource("facebook"), null);
  assert.equal(normalizeSignupSource("<script>"), null);
  assert.equal(normalizeSignupSource(null), null);
});

test("how-heard answers are allowlisted", () => {
  assert.equal(normalizeHeardAbout("perfect_game"), "perfect_game");
  assert.equal(normalizeHeardAbout("coach_team"), "coach_team");
  assert.equal(normalizeHeardAbout("spam"), null);
  assert.equal(normalizeHeardAbout(""), null);
});

test("labels", () => {
  assert.match(signupSourceLabel("pg"), /Perfect Game/);
  assert.equal(signupSourceLabel(null), "Direct or other");
  assert.equal(heardAboutLabel("friend"), "Friend");
  assert.equal(heardAboutLabel(null), "No answer");
});
