import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NeedsTickerBar } from "@/components/needs-ticker-bar";
import { neededByError, parseFillIn } from "@/lib/board-rules";
import {
  neededSoonDateLabel,
  neededSoonPositionLabel,
  seeAllOpeningsCopy,
  selectNeededSoon,
  tickerCopy,
} from "@/lib/need-highlights";
import type { OpenNeedHighlight } from "@/lib/board";

function need(overrides: Partial<OpenNeedHighlight> = {}): OpenNeedHighlight {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    ageGroup: "12U",
    county: "Will",
    state: "IL",
    playersNeeded: 2,
    positions: ["Pitcher"],
    startsOn: "2027-03-06",
    neededBy: null,
    fillIn: false,
    createdAt: new Date("2026-12-20T12:00:00Z"),
    ...overrides,
  };
}

test("ticker copy uses the live count and county/state only", () => {
  const line = tickerCopy(20, [
    need({ ageGroup: "12U", county: "Will", state: "IL" }),
    need({ id: "2", ageGroup: "9U", county: "Cook", state: "IL" }),
  ]);
  assert.equal(line, "20 TEAMS NEED PLAYERS • 12U Will Co., IL • 9U Cook Co., IL");
  assert.doesNotMatch(line, /Storm|Coach|Chicago|Fishers|@|phone/i);
});

test("needed soon prefers dates in the next 14 days, then newest open Needs", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  const picked = selectNeededSoon(
    [
      need({
        id: "old",
        neededBy: null,
        createdAt: new Date("2026-12-01T12:00:00Z"),
      }),
      need({
        id: "later",
        neededBy: "2027-01-20",
        createdAt: new Date("2026-12-22T12:00:00Z"),
      }),
      need({
        id: "soon-b",
        neededBy: "2026-12-28",
        createdAt: new Date("2026-12-10T12:00:00Z"),
      }),
      need({
        id: "soon-a",
        neededBy: "2026-12-24",
        fillIn: true,
        createdAt: new Date("2026-12-11T12:00:00Z"),
      }),
      need({
        id: "newest",
        neededBy: null,
        createdAt: new Date("2026-12-23T12:00:00Z"),
      }),
    ],
    now,
  );
  assert.deepEqual(
    picked.map((row) => row.id),
    ["soon-a", "soon-b", "newest", "later"],
  );
});

test("needed soon stays at 4 cards and is empty only when there are no Needs", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  assert.deepEqual(selectNeededSoon([], now), []);
  const many = Array.from({ length: 6 }, (_, index) =>
    need({
      id: String(index),
      createdAt: new Date(`2026-12-${10 + index}T12:00:00Z`),
    }),
  );
  assert.equal(selectNeededSoon(many, now).length, 4);
});

test("card labels stay county/state and optional date or fill-in", () => {
  assert.equal(neededSoonDateLabel(need({ neededBy: "2026-12-28" })), "Needed by Dec 28");
  assert.equal(neededSoonDateLabel(need({ neededBy: null, startsOn: "2027-03-06" })), "Spring 2027");
  assert.equal(neededSoonPositionLabel(["Pitcher", "Catcher"]), "P, C");
  assert.equal(neededSoonPositionLabel([]), null);
  assert.equal(seeAllOpeningsCopy(20), "See all 20 openings →");
});

test("needed by is optional and fill-in parses checkbox values", () => {
  assert.equal(neededByError(""), null);
  assert.equal(neededByError("2026-12-28"), null);
  assert.match(neededByError("12/28/2026") ?? "", /needed-by date/);
  assert.equal(parseFillIn("on"), true);
  assert.equal(parseFillIn(true), true);
  assert.equal(parseFillIn(""), false);
  assert.equal(parseFillIn(undefined), false);
});

test("the ticker markup can pause and hides the duplicate copy for reduced motion via CSS", () => {
  const html = renderToStaticMarkup(<NeedsTickerBar text="20 TEAMS NEED PLAYERS • 12U Will Co., IL" />);
  assert.match(html, /20 TEAMS NEED PLAYERS/);
  assert.match(html, /12U Will Co., IL/);
  assert.match(html, /aria-label="Open coach needs"/);
  assert.equal((html.match(/needs-ticker-copy/g) ?? []).length, 2);
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /needs-ticker:hover .needs-ticker-track/);
  assert.match(css, /needs-ticker.is-paused .needs-ticker-track/);
});

test("privacy and terms mention the optional Needed by date and fill-in flag", () => {
  const privacy = readFileSync("src/content/legal/privacy.md", "utf8");
  const terms = readFileSync("src/content/legal/terms.md", "utf8");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /optional Needed by date and a fill-in \/ guest weekend indicator/);
    assert.match(doc, /county and state only, with no personal contact details/);
  }
});
