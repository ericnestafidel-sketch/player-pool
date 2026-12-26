import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NeedCard } from "@/components/need-card";
import { NightBoard, openNeedsNowLabel } from "@/components/night-board";
import { NeedSummary, type NeedSummaryData } from "@/components/need-summary";

const ID = "6a1c5d0e-0f3a-4a8e-9a39-2f7d7a5f8b11";

function need(overrides: Partial<NeedSummaryData> = {}): NeedSummaryData {
  return {
    ageGroup: "10U",
    positions: ["Pitcher", "Catcher", "First base", "Utility"],
    skillLevels: ["AA", "A"],
    county: "Montgomery",
    state: "IN",
    eventName: "USSSA Spring Opener",
    startsOn: "2027-03-06",
    endsOn: "2027-03-07",
    playersNeeded: 2,
    closesOn: "2027-03-01",
    needState: "open",
    ...overrides,
  };
}

test("the night board uses the direction C headline, count, and trust row", () => {
  const html = renderToStaticMarkup(
    <NightBoard openCount={1} canPost={false}>
      <p>cards</p>
    </NightBoard>,
  );
  for (const text of [
    "Who needs a player",
    "right now?",
    "1 open need right now",
    "No names, no towns",
    "county and state only",
    "Hand-approved coaches",
    "Listed by number",
    "Messages stay in-app",
    "cards",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("/board/new"));
  assert.ok(!html.includes("Post a need"));
});

test("the live count pluralizes and a coach can post from the board", () => {
  assert.equal(openNeedsNowLabel(0), "0 open needs right now");
  assert.equal(openNeedsNowLabel(1), "1 open need right now");
  assert.equal(openNeedsNowLabel(2), "2 open needs right now");
  const html = renderToStaticMarkup(
    <NightBoard openCount={2} canPost>
      <p>spots</p>
    </NightBoard>,
  );
  assert.ok(html.includes("2 open needs right now"));
  assert.ok(html.includes('href="/board/new"'));
  assert.ok(html.includes("Post a need"));
});

test("the county density strip sits under the live count and stays county and state only", () => {
  const html = renderToStaticMarkup(
    <NightBoard
      openCount={12}
      canPost={false}
      openNeeds={[
        { county: "Cook", state: "IL" },
        { county: "Cook County", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "St. Joseph", state: "IN" },
        { county: "Saint Joseph County", state: "IN" },
        { county: "St. Joseph", state: "IN" },
      ]}
    >
      <p>cards</p>
    </NightBoard>,
  );
  const countAt = html.indexOf("12 open needs right now");
  const stripAt = html.indexOf("Cook County, IL — 9 openings · St. Joseph County, IN — 3 openings");
  const cardsAt = html.indexOf("cards");
  assert.ok(countAt >= 0);
  assert.ok(stripAt > countAt);
  assert.ok(cardsAt > stripAt);
  assert.ok(html.includes("county-density"));
  const strip = html.slice(stripAt, html.indexOf("</p>", stripAt));
  assert.equal(strip.includes("Cook County, IL — 9 openings · St. Joseph County, IN — 3 openings"), true);
  assert.equal(strip.toLowerCase().includes("team"), false);
  assert.equal(strip.toLowerCase().includes("coach"), false);
});

test("the county density strip is omitted when fewer than two counties qualify", () => {
  const html = renderToStaticMarkup(
    <NightBoard
      openCount={4}
      canPost={false}
      openNeeds={[
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Cook", state: "IL" },
        { county: "Will", state: "IL" },
      ]}
    >
      <p>cards</p>
    </NightBoard>,
  );
  assert.ok(html.includes("4 open needs right now"));
  assert.equal(html.includes("county-density"), false);
  assert.equal(html.includes("openings"), false);
});

test("a parent sees apply and profile links, with county and state only", () => {
  const html = renderToStaticMarkup(
    <NeedCard id={ID} mine={false} notes="Have 1-2 open roster spots." audience="parent" need={need()} />,
  );
  for (const text of [
    "10U",
    "AGE GROUP",
    "2 PLAYERS NEEDED",
    "Montgomery Co., IN",
    ">P<",
    ">C<",
    ">1B<",
    ">UT<",
    "USSSA AA",
    "USSSA A",
    "Spring 2027",
    "USSSA Spring Opener",
    "Mar 6–7",
    "Closes Mar 1",
    "Have 1-2 open roster spots.",
    "Apply with a Player #",
    "Your players",
    'href="/board/' + ID + '#apply"',
    'href="/parent"',
    "chip red",
  ]) {
    assert.ok(html.includes(text), text + " in " + html);
  }
  assert.ok(!html.toLowerCase().includes("team"));
  assert.ok(!html.toLowerCase().includes("coach"));
  assert.ok(!html.includes("Sign in to apply"));
});

test("a coach opens a need without an apply button, and their own post stays labeled", () => {
  const other = renderToStaticMarkup(
    <NeedCard id={ID} mine={false} notes={null} audience="other" need={need({ playersNeeded: 1 })} />,
  );
  assert.ok(other.includes("1 PLAYER NEEDED"));
  assert.ok(!other.includes("1 PLAYERS"));
  assert.ok(other.includes("Open need"));
  assert.ok(other.includes('href="/board/' + ID + '"'));
  assert.ok(!other.includes("#apply"));
  assert.ok(!other.includes("List my player"));
  const mine = renderToStaticMarkup(
    <NeedCard id={ID} mine notes="Mine." audience="other" need={need()} />,
  );
  assert.ok(mine.includes("Your post"));
  assert.ok(mine.includes("Open your post"));
});

test("a need with no skill level has no blank level chip", () => {
  const html = renderToStaticMarkup(
    <NeedCard
      id={ID}
      mine={false}
      notes="Weekend spot."
      audience="parent"
      need={need({ skillLevels: [], eventName: "Spring Opener" })}
    />,
  );
  assert.ok(html.includes("Montgomery Co., IN"));
  assert.ok(html.includes("10U"));
  assert.ok(html.includes("Spring Opener"));
  assert.equal(html.includes("USSSA"), false);
  assert.equal(html.includes("chip red"), false);
  assert.equal(html.includes(">·<"), false);
  const messy = renderToStaticMarkup(
    <NeedCard
      id={ID}
      mine={false}
      notes={null}
      audience="other"
      need={need({ skillLevels: ["", "  ", "AA", "AA"] })}
    />,
  );
  assert.equal((messy.match(/USSSA AA/g) ?? []).length, 1);
  assert.equal(messy.includes("USSSA <"), false);
  assert.equal(messy.includes("chip red\"></li>"), false);
  const detail = renderToStaticMarkup(
    <NeedSummary need={need({ skillLevels: ["", " "], eventName: "Spring Opener" })} />,
  );
  assert.ok(detail.includes("Montgomery Co., IN"));
  assert.equal(detail.includes("USSSA"), false);
  assert.equal((detail.match(/class="need-chip"/g) ?? []).length, 1);
});

test("a filled need is not clickable for anyone except the coach who posted it", () => {
  const filled = renderToStaticMarkup(
    <NeedCard id={ID} mine={false} notes="Done." audience="parent" need={need({ needState: "filled" })} />,
  );
  assert.equal(filled.includes("href="), false);
  assert.ok(filled.includes("Filled"));
  assert.ok(filled.includes("is-inactive"));
  assert.ok(filled.includes("Montgomery Co., IN"));
  const own = renderToStaticMarkup(
    <NeedCard id={ID} mine notes={null} audience="other" need={need({ needState: "closed" })} />,
  );
  assert.ok(own.includes("Closed"));
  assert.ok(own.includes('href="/board/' + ID + '"'));
  assert.ok(!own.includes("#apply"));
});
