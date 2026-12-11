import assert from "node:assert/strict";
import test from "node:test";
import { notePrivacyError } from "@/lib/player-rules";
import { boardNoteError } from "@/lib/board-rules";

test("player note filter catches town names", () => {
  for (const value of [
    "from Crawfordsville",
    "We are from crawfordsville",
    "lives in Marion",
    "lives in marion",
    "Based in Carmel, great glove",
    "Hometown: Fishers",
    "Plays travel ball in Terre Haute",
    "Strong arm. Noblesville kid.",
  ]) {
    assert.match(notePrivacyError(value) ?? "", /town/, value);
  }
});

test("player note filter allows county, state, and baseball phrases", () => {
  for (const value of [
    "Strong arm, good glove, loves to pitch.",
    "Lives in Boone County",
    "from Indiana",
    "Based in Hamilton County, Ohio",
    "Plays Travel Baseball and USSSA tournaments.",
    "Hits from the left side, throws from a low slot.",
    "Available for pickup on weekends in the summer.",
  ]) {
    assert.equal(notePrivacyError(value), null, value);
  }
});

test("coach Needs Board notes now reject town mentions (county only)", () => {
  assert.match(boardNoteError("Tournament in Crawfordsville this weekend, lives in Carmel area") ?? "", /county only/i);
});
