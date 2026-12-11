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
  assert.equal(normalizeSignupSource("seo-indy12u"), "seo-indy12u");
  assert.equal(normalizeSignupSource(" SEO-Guest "), "seo-guest");
  assert.equal(normalizeSignupSource("seo-other"), null);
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
  assert.match(signupSourceLabel("seo-indy12u"), /Indianapolis 12U/);
  assert.match(signupSourceLabel("seo-guest"), /Guest players/);
  assert.equal(signupSourceLabel(null), "Direct or other");
  assert.equal(heardAboutLabel("friend"), "Friend");
  assert.equal(heardAboutLabel(null), "No answer");
});
