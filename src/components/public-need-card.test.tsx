import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicNeedCard } from "@/components/public-need-card";
import { BoardStateFilter } from "@/components/board-state-filter";

test("the public card shows the nine fields and Sign in to apply, with no link to a Need page", () => {
  const html = renderToStaticMarkup(
    <PublicNeedCard
      need={{
        ageGroup: "12U", positions: ["Pitcher", "Catcher"], skillLevels: ["AA"], county: "Boone", state: "IN",
        startsOn: "2027-03-06", endsOn: "2027-03-07", playersNeeded: 2, season: "Spring 2027",
        note: "Need a pitcher for a weekend tournament.",
      }}
    />,
  );
  for (const text of [
    "12U",
    ">P<",
    ">C<",
    "USSSA AA",
    "Boone Co., IN",
    "2 PLAYERS NEEDED",
    "Mar 6–7",
    "Spring 2027",
    "weekend tournament",
    "Sign in to apply",
    "List my player",
    'href="/sign-up"',
    "chip red",
  ]) {
    assert.ok(html.includes(text), text + " in " + html);
  }
  assert.ok(!html.includes("2 PLAYER NEEDED"), "plural badge");
  assert.ok(!html.includes("/board/"), "no link to a Need page");
  assert.ok(html.includes("/sign-in"));
  assert.ok(!html.toLowerCase().includes("team"));
  assert.ok(!html.toLowerCase().includes("coach"));
});

test("a public Need with no skill level shows no blank level badge", () => {
  const html = renderToStaticMarkup(
    <PublicNeedCard
      need={{
        ageGroup: "12U",
        positions: ["Pitcher"],
        skillLevels: [],
        county: "Boone",
        state: "IN",
        startsOn: "2027-03-06",
        endsOn: "2027-03-07",
        playersNeeded: 1,
        season: "Spring 2027",
        note: null,
      }}
    />,
  );
  assert.ok(html.includes("Boone Co., IN"));
  assert.ok(html.includes(">P<"));
  assert.equal(html.includes("USSSA"), false);
  assert.equal(html.includes("chip red"), false);
  const blanks = renderToStaticMarkup(
    <PublicNeedCard
      need={{
        ageGroup: "12U",
        positions: ["Pitcher"],
        skillLevels: ["", " "],
        county: "Boone",
        state: "IN",
        startsOn: "2027-03-06",
        endsOn: "2027-03-07",
        playersNeeded: 1,
        season: "Spring 2027",
        note: null,
      }}
    />,
  );
  assert.equal(blanks.includes("USSSA"), false);
  assert.equal(blanks.includes("chip red"), false);
});

test("a Need with no real county shows the state name only", () => {
  const html = renderToStaticMarkup(
    <PublicNeedCard
      need={{ ageGroup: "10U", positions: ["Shortstop"], skillLevels: ["A"], county: null, state: "OH", startsOn: "2027-04-03", endsOn: "2027-04-03", playersNeeded: 1, season: "Spring 2027", note: null }}
    />,
  );
  assert.ok(html.includes("Ohio"));
  assert.ok(html.includes("1 PLAYER NEEDED"));
  assert.ok(!html.includes("1 PLAYERS"));
});

test("the state filter links are shareable URLs", () => {
  const html = renderToStaticMarkup(<BoardStateFilter selected="IL" />);
  for (const href of ['href="/board"', 'href="/board?state=IN"', 'href="/board?state=IL"', 'href="/board?state=OH"']) {
    assert.ok(html.includes(href), href);
  }
  assert.ok(html.includes('aria-current="page"'));
});
