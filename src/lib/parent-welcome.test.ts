import assert from "node:assert/strict";
import test from "node:test";
import { NEARBY_MILES } from "@/lib/county-distance";
import { parentWelcomeCopy, parentWelcomeDue, PARENT_WELCOME_SUBJECT } from "@/lib/parent-welcome";

const base = {
  displayName: "Sam Rivera",
  parentLink: "https://player-pool.net/parent",
  contactLink: "https://player-pool.net/contact",
  launchPhase: true,
  freeSeasonGranted: true,
};

test("parent welcome covers privacy, relay, alerts, availability, and reporting", () => {
  const { subject, text } = parentWelcomeCopy(base);
  assert.equal(subject, PARENT_WELCOME_SUBJECT);
  assert.match(text, /^Hi Sam,/);
  assert.match(text, /Thank you for listing your player on Player Pool/);
  assert.match(text, /visible only to coaches who are logged in and whom we approve by hand/);
  assert.match(text, /county and state only/);
  assert.match(text, /never show your email, phone, or address/);
  assert.match(text, /message relay/);
  assert.match(text, /You choose whether to reply, and you can block a coach/);
  assert.match(text, /when a coach messages you/);
  assert.match(text, new RegExp(`within about ${NEARBY_MILES} miles`));
  assert.match(text, /pause or delete the profile any time/);
  assert.match(text, /https:\/\/player-pool\.net\/parent/);
  assert.match(text, /If anything feels off/);
  assert.match(text, /https:\/\/player-pool\.net\/contact/);
  assert.match(text, /The Player Pool team$/);
});

test("parent welcome has no Eric, no counts, no affiliations, and no unsubscribe link", () => {
  for (const launchPhase of [true, false]) {
    for (const freeSeasonGranted of [true, false]) {
      const { text } = parentWelcomeCopy({ ...base, launchPhase, freeSeasonGranted });
      assert.doesNotMatch(text, /Eric|O'Hair/i);
      assert.doesNotMatch(text, /\d[\d,]*\s+(players|coaches|families|visitors)/i);
      assert.doesNotMatch(text, /endorse|affiliated|partner|official/i);
      assert.doesNotMatch(text, /unsubscribe/i);
    }
  }
});

test("greeting uses a plain first name only", () => {
  assert.match(parentWelcomeCopy({ ...base, displayName: "Mary-Ann O'Neil" }).text, /^Hi Mary-Ann,/);
  assert.match(parentWelcomeCopy({ ...base, displayName: "  " }).text, /^Hi there,/);
  assert.match(parentWelcomeCopy({ ...base, displayName: "parent@example.com" }).text, /^Hi there,/);
});

test("during launch, the free-season line is personal only when the parent's player has the grant", () => {
  const granted = parentWelcomeCopy({ ...base, launchPhase: true, freeSeasonGranted: true }).text;
  assert.match(granted, /joining us during our launch/);
  assert.match(granted, /Your player's Spring 2027 season listing is free through May 31, 2027\./);
  const general = parentWelcomeCopy({ ...base, launchPhase: true, freeSeasonGranted: false }).text;
  assert.match(general, /joining us during our launch/);
  assert.match(general, /The first players to join get their Spring 2027 season listing free through May 31, 2027\./);
  assert.doesNotMatch(general, /Your player's Spring 2027/);
});

test("after the free launch spots are used, the parent welcome drops the launch wording", () => {
  const { text } = parentWelcomeCopy({ ...base, launchPhase: false });
  assert.doesNotMatch(text, /launch/i);
  assert.doesNotMatch(text, /Spring 2027/);
  assert.match(text, /Thank you for listing your player on Player Pool\./);
});

test("once-only: due only with a real player and no earlier welcome", () => {
  assert.equal(parentWelcomeDue({ realPlayerCount: 0, welcomeEmailedAt: null }), false);
  assert.equal(parentWelcomeDue({ realPlayerCount: 1, welcomeEmailedAt: null }), true);
  assert.equal(parentWelcomeDue({ realPlayerCount: 3, welcomeEmailedAt: null }), true);
  assert.equal(parentWelcomeDue({ realPlayerCount: 1, welcomeEmailedAt: new Date() }), false);
  assert.equal(parentWelcomeDue({ realPlayerCount: 2, welcomeEmailedAt: new Date() }), false);
});
