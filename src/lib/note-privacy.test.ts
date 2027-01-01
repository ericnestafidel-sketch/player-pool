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

const COACH_FACILITY_NOTE =
  "1-2 openings for the 2027 Spring / Summer season! Competitive AA / AAA environment. (Will play both). ALL POSITIONS WILL BE CONSIDERED, INCLUDING INFIELD! Our own 6 field complex • 7,000+ sqft private indoor facility with 24/7 access (reservation and some walk-in availability). • Professional training staff • Private and small group lessons • 9-10 tournaments (including 1 out of state) Late Winter Indoor Practices start January 15th!";

test("note filter catches likely names", () => {
  for (const value of [
    "my son John plays short",
    "My daughter Emma can pitch",
    "his name is Liam",
    "Ask for John Smith",
    "coach Mike Davis",
    "Jake Miller plays short",
  ]) {
    assert.match(notePrivacyError(value) ?? "", /name/, value);
  }
  assert.equal(
    notePrivacyError("Ask for John Smith"),
    'The note cannot include a person\'s name ("John Smith"). Try lowercase.',
  );
  assert.equal(
    notePrivacyError("coach Mike Davis"),
    'The note cannot include a person\'s name ("Mike Davis"). Try lowercase.',
  );
});

test("note filter allows ordinary baseball notes", () => {
  for (const value of [
    "Strong arm, good glove, loves to pitch.",
    "Plays Travel Baseball and USSSA tournaments.",
    "Available for pickup on weekends in the summer.",
    "Can play Little League and travel.",
    "Indoor Practices start January 15th.",
    "Private and small group lessons. Professional training staff.",
    COACH_FACILITY_NOTE,
  ]) {
    assert.equal(notePrivacyError(value), null, value);
  }
});

test("note filter still catches email, phone, and address", () => {
  assert.match(notePrivacyError("me@example.com") ?? "", /email/);
  assert.match(notePrivacyError("Call 317-555-1212") ?? "", /phone/);
  assert.match(notePrivacyError("123 Main Street") ?? "", /address/);
});
