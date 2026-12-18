import assert from "node:assert/strict";
import test from "node:test";
import { coachWelcomeCopy, welcomeGreeting, COACH_WELCOME_SUBJECT } from "@/lib/coach-welcome";
import { NEARBY_MILES } from "@/lib/county-distance";

const input = {
  fullName: "Sam Rivera",
  searchLink: "https://player-pool.net/coach/search",
  postLink: "https://player-pool.net/board/new",
  boardLink: "https://player-pool.net/board",
  contactLink: "https://player-pool.net/contact",
  settingsLink: "https://player-pool.net/coach/profile",
  unsubscribeUrl: "https://player-pool.net/unsubscribe/22222222-2222-4222-8222-222222222222",
};

test("the welcome email covers the site, the Needs Board, launch phase, and nearby-player emails", () => {
  const { subject, text } = coachWelcomeCopy(input);
  assert.equal(subject, COACH_WELCOME_SUBJECT);
  assert.match(text, /^Hi Sam,/);
  assert.match(text, /Thank you for joining Player Pool this early/);
  assert.match(text, /grateful/);
  assert.match(text, /Thank you again for being part of this from the start\.\n\nThe Player Pool team$/);
  assert.match(text, /Indiana, Illinois, and Ohio/);
  assert.match(text, /message relay/);
  assert.match(text, /age, position, skill level, and area/);
  assert.match(text, /Post your first open spot:\nhttps:\/\/player-pool\.net\/board\/new/);
  assert.match(text, /Search players:\nhttps:\/\/player-pool\.net\/coach\/search/);
  const postAt = text.indexOf("Post your first open spot:");
  const searchAt = text.indexOf("Search players:");
  assert.ok(postAt >= 0 && postAt < searchAt);
  assert.match(text, /Coach Needs Board/);
  assert.match(text, /launch phase/);
  assert.match(text, /Feedback is welcome/);
  assert.match(text, new RegExp(`within about ${NEARBY_MILES} miles matches an open Need you posted`));
  for (const link of Object.values(input).filter((value) => value.startsWith("https://"))) {
    assert.ok(text.includes(link), link);
  }
  assert.match(text, /The Player Pool team$/);
});

test("the welcome email mentions the Founding Coach badge only for founding coaches", () => {
  assert.match(coachWelcomeCopy({ ...input, founding: true }).text, /As one of our first 30 coaches, you have a Founding Coach badge\./);
  assert.doesNotMatch(coachWelcomeCopy(input).text, /Founding Coach/);
});

test("the welcome email adds one invite line only when a link is passed", () => {
  const link = "https://player-pool.net/join?ref=coach-abcdefghjk";
  assert.doesNotMatch(coachWelcomeCopy(input).text, /invite link/i);
  const withInvite = coachWelcomeCopy({ ...input, inviteLine: `Know a coach who needs a player? Send them your invite link: ${link}` });
  assert.match(withInvite.text, new RegExp(link.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(withInvite.text, /The Player Pool team$/);
  assert.doesNotMatch(withInvite.text, /\bEric\b/);
});

test("the welcome email has no Eric, no counts, and no affiliation claims", () => {
  const { text } = coachWelcomeCopy(input);
  assert.doesNotMatch(text, /Eric|O'Hair/i);
  assert.doesNotMatch(text, /\d[\d,]*\s+(players|coaches|families|visitors)/i);
  assert.doesNotMatch(text, /endorse|affiliated|partner|official/i);
});

test("greeting uses a plain first name only", () => {
  assert.equal(welcomeGreeting("Mary-Ann O'Neil"), "Hi Mary-Ann,");
  assert.equal(welcomeGreeting("  "), "Hi there,");
  assert.equal(welcomeGreeting("coach@example.com Smith"), "Hi there,");
  assert.equal(welcomeGreeting("12345"), "Hi there,");
});

test("while free launch spots remain, the welcome email keeps the launch-phase wording", () => {
  for (const launchPhase of [undefined, true]) {
    const { text } = coachWelcomeCopy({ ...input, launchPhase });
    assert.match(text, /Thank you for joining Player Pool this early\./);
    assert.match(text, /during our launch\./);
    assert.match(text, /We are still in our launch phase, so the pool is growing and new players are being added\./);
    assert.doesNotMatch(text, /The pool keeps growing as new families join/);
  }
});

test("after the free launch spots are used, the welcome email drops the launch-phase wording", () => {
  const { text } = coachWelcomeCopy({ ...input, launchPhase: false });
  assert.match(text, /Thank you for joining Player Pool\. Your coach account is approved, and we are grateful to have you\./);
  assert.match(text, /The pool keeps growing as new families join\. Feedback is welcome, and you can send it here:/);
  assert.doesNotMatch(text, /launch/i);
  assert.doesNotMatch(text, /\d[\d,]*\s+(players|coaches|families|visitors)/i);
  assert.match(text, /The Player Pool team$/);
});
