import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeHero } from "@/components/home-hero";
import { SamplePlayerCard } from "@/components/sample-player-card";
import {
  PERFECT_GAME_FEATURED_EVENTS_HREF,
  PERFECT_GAME_SHARE_COPY,
} from "@/components/perfect-game-partner";
import { PERFECT_GAME_FACT } from "@/lib/indy-12u";

test("the hero proof strip uses the real count and links to the board", () => {
  const html = renderToStaticMarkup(<HomeHero openNeeds={3} states={["IN", "IL", "OH"]} signupStatus="open" />);
  for (const text of [
    "3 open needs in IN/IL/OH right now.",
    "See the Coach Needs Board",
    'href="/board"',
    "List my player",
    "I&#x27;m a coach — request access",
    "Need a player? Need a team? Player Pool&#x27;s got you.",
    "No names, no addresses, no phone numbers shown.",
    PERFECT_GAME_SHARE_COPY,
    "pg-logo.webp",
    `href="${PERFECT_GAME_FEATURED_EVENTS_HREF}"`,
    "Sample profile",
    "Not a real player.",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.includes("experienced baseball staff"), false);
  assert.equal(html.includes(PERFECT_GAME_FACT), false);
  assert.equal(html.includes("Shared with Perfect Game teams"), false);
  assert.equal((html.match(/<img/g) ?? []).length, 2);
  assert.ok(html.includes("Player Pool travel baseball logo"));
  assert.equal((html.match(/alt="Perfect Game"/g) ?? []).length, 1);
  assert.equal(html.split(`href="${PERFECT_GAME_FEATURED_EVENTS_HREF}"`).length - 1, 1);
  const headlineAt = html.indexOf("Get your player seen by travel coaches");
  const sloganAt = html.indexOf("Need a player? Need a team? Player Pool&#x27;s got you.");
  assert.ok(headlineAt >= 0 && sloganAt > headlineAt);
});

test("zero open needs stays an honest empty state with no invented count", () => {
  const html = renderToStaticMarkup(<HomeHero openNeeds={0} states={["IN", "IL", "OH"]} signupStatus="open" />);
  assert.ok(html.includes("No open needs right now — check back soon."));
  assert.ok(html.includes("See the Coach Needs Board"));
  assert.equal(html.includes("1 open need"), false);
  assert.equal(/\b[1-9]\d* open needs\b/.test(html), false);
});

test("the sample card shows the anonymous fields coaches see and no child identity", () => {
  const html = renderToStaticMarkup(<SamplePlayerCard />);
  for (const text of [
    "Sample profile",
    "Not a real player.",
    "Player #234",
    "12U",
    "AA",
    "Hamilton Co., IN",
    "Open to pickup/sub weekends",
    ">P<",
    ">SS<",
    "Mar 6",
    "open",
    "Spring 2027",
  ]) {
    assert.ok(html.includes(text), text + " in " + html);
  }
  assert.equal(html.includes("href="), false);
  assert.equal(/\b(email|phone|@[a-z]|street|school)\b/i.test(html), false);
  assert.equal(/\b(Carmel|Indianapolis|Noblesville)\b/.test(html), false);
});
