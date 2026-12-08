import assert from "node:assert/strict";
import test from "node:test";
import { notePrivacyError } from "@/lib/player-rules";

test("note filter catches social handles, apps, and links", () => {
  for (const value of [
    "Follow @slugger12",
    "find me on instagram",
    "Snap: kid22",
    "on TikTok a lot",
    "message on facebook",
    "see www.example.com",
    "https://example.com/video",
  ]) {
    assert.ok(notePrivacyError(value), value);
  }
});

test("note filter catches spelled-out phone numbers", () => {
  assert.match(
    notePrivacyError("call three one seven five five five one two one two") ?? "",
    /phone/,
  );
});

test("note filter catches likely names", () => {
  for (const value of ["my son John plays short", "My daughter Emma can pitch", "his name is Liam", "Ask for John Smith"]) {
    assert.match(notePrivacyError(value) ?? "", /name/, value);
  }
});

test("note filter allows ordinary baseball notes", () => {
  for (const value of [
    "Strong arm, good glove, loves to pitch.",
    "Plays Travel Baseball and USSSA tournaments.",
    "Available for pickup on weekends in the summer.",
    "Can play Little League and travel.",
  ]) {
    assert.equal(notePrivacyError(value), null, value);
  }
});

test("note filter still catches email, phone, and address", () => {
  assert.match(notePrivacyError("me@example.com") ?? "", /email/);
  assert.match(notePrivacyError("Call 317-555-1212") ?? "", /phone/);
  assert.match(notePrivacyError("123 Main Street") ?? "", /address/);
});
