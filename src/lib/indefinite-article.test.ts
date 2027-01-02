import assert from "node:assert/strict";
import test from "node:test";
import { indefiniteArticle, withIndefiniteArticle } from "@/lib/indefinite-article";
import { nearbyNeedsLine } from "@/lib/parent-draft-screen1";
import { matchedNeedsPreviewLine } from "@/lib/preview-match";

test("a/an helper uses spoken age groups and letter skill levels", () => {
  assert.equal(indefiniteArticle("8U"), "an");
  assert.equal(indefiniteArticle("11U"), "an");
  assert.equal(indefiniteArticle("11U shortstop"), "an");
  assert.equal(indefiniteArticle("12U"), "a");
  assert.equal(indefiniteArticle("12U catcher"), "a");
  assert.equal(indefiniteArticle("18U"), "an");
  assert.equal(indefiniteArticle("AA"), "an");
  assert.equal(indefiniteArticle("AAA"), "an");
  assert.equal(indefiniteArticle("A"), "an");
  assert.equal(indefiniteArticle("Major"), "a");
  assert.equal(indefiniteArticle("Rec / developing"), "a");
  assert.equal(withIndefiniteArticle("11U shortstop"), "an 11U shortstop");
  assert.equal(withIndefiniteArticle("12U catcher"), "a 12U catcher");
  assert.equal(withIndefiniteArticle("AA player"), "an AA player");
});

test("preview and nearby-needs lines use a/an before the age group", () => {
  assert.equal(matchedNeedsPreviewLine(3, "11U", "Shortstop"), "3 teams near you are looking for an 11U shortstop");
  assert.equal(matchedNeedsPreviewLine(1, "8U", "Pitcher"), "1 team near you is looking for an 8U pitcher");
  assert.equal(matchedNeedsPreviewLine(3, "12U", "Catcher"), "3 teams near you are looking for a 12U catcher");
  assert.equal(nearbyNeedsLine(2, "11U", "Shortstop"), "2 teams near you are looking for an 11U shortstop");
  assert.equal(nearbyNeedsLine(1, "12U", "Catcher"), "1 team near you is looking for a 12U catcher");
});
