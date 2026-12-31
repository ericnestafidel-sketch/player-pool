import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NeededSoonCard } from "@/components/needed-soon";
import { NeedsTickerBar } from "@/components/needs-ticker-bar";
import { neededByError, parseFillIn } from "@/lib/board-rules";
import {
  neededSoonDateLabel,
  neededSoonFillInBadge,
  neededSoonPositionLabel,
  neededSoonWeekendPhrase,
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

test("ticker puts urgent fill-ins first with a SUB weekend label", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  const line = tickerCopy(
    4,
    [
      need({ id: "newest", ageGroup: "12U", county: "Will", state: "IL", createdAt: new Date("2026-12-23T12:00:00Z") }),
      need({
        id: "sub-later",
        ageGroup: "10U",
        county: "Boone",
        state: "IN",
        fillIn: true,
        neededBy: "2026-12-27",
        createdAt: new Date("2026-12-22T12:00:00Z"),
      }),
      need({
        id: "sub-soon",
        ageGroup: "11U",
        county: "Knox",
        state: "IN",
        fillIn: true,
        neededBy: "2026-12-26",
        createdAt: new Date("2026-12-21T12:00:00Z"),
      }),
      need({
        id: "urgent-regular",
        ageGroup: "9U",
        county: "Cook",
        state: "IL",
        neededBy: "2026-12-24",
        createdAt: new Date("2026-12-20T12:00:00Z"),
      }),
    ],
    now,
  );
  assert.equal(
    line,
    "4 TEAMS NEED PLAYERS • SUB 11U Knox Co., IN · This weekend • SUB 10U Boone Co., IN · This weekend • 12U Will Co., IL • 9U Cook Co., IL",
  );
  assert.doesNotMatch(line, /Storm|Coach|Chicago|Fishers|Vincennes|@|phone/i);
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

test("needed soon puts urgent fill-ins first, soonest first, then other urgent Needs", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  const picked = selectNeededSoon(
    [
      need({
        id: "urgent-sooner",
        neededBy: "2026-12-24",
        fillIn: false,
        createdAt: new Date("2026-12-22T12:00:00Z"),
      }),
      need({
        id: "fill-later",
        neededBy: "2026-12-28",
        fillIn: true,
        createdAt: new Date("2026-12-10T12:00:00Z"),
      }),
      need({
        id: "fill-sooner",
        neededBy: "2026-12-26",
        fillIn: true,
        createdAt: new Date("2026-12-11T12:00:00Z"),
      }),
      need({
        id: "fill-not-soon",
        neededBy: "2027-01-20",
        fillIn: true,
        createdAt: new Date("2026-12-23T12:00:00Z"),
      }),
      need({
        id: "newest",
        neededBy: null,
        createdAt: new Date("2026-12-23T18:00:00Z"),
      }),
    ],
    now,
  );
  assert.deepEqual(
    picked.map((row) => row.id),
    ["fill-sooner", "fill-later", "urgent-sooner", "newest"],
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
  const later = new Date("2026-12-01T17:00:00Z");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2026-12-28" }), later), "Needed by Dec 28");
  assert.equal(neededSoonDateLabel(need({ neededBy: null, startsOn: "2027-03-06" })), "Spring 2027");
  assert.equal(neededSoonPositionLabel(["Pitcher", "Catcher"]), "P, C");
  assert.equal(neededSoonPositionLabel([]), null);
  assert.equal(seeAllOpeningsCopy(20), "See all 20 openings →");
  assert.deepEqual(neededSoonFillInBadge(need({ fillIn: true, neededBy: "2027-01-20" }), later), {
    label: "Fill-in",
    urgent: false,
  });
});

test("urgent date labels are weekend-aware and use the needed-by day", () => {
  const wednesday = new Date("2026-12-23T17:00:00Z");
  assert.equal(neededSoonWeekendPhrase("2026-12-25", wednesday), "This weekend");
  assert.equal(neededSoonWeekendPhrase("2026-12-26", wednesday), "This weekend");
  assert.equal(neededSoonWeekendPhrase("2026-12-27", wednesday), "This weekend");
  assert.equal(neededSoonWeekendPhrase("2027-01-02", wednesday), "Next weekend");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2026-12-26" }), wednesday), "This weekend · Sat Dec 26");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2027-01-02" }), wednesday), "Next weekend · Sat Jan 2");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2026-12-29" }), wednesday), "Needed by Tue Dec 29");
  assert.equal(
    tickerCopy(
      1,
      [need({ ageGroup: "11U", county: "Knox", state: "IN", fillIn: true, neededBy: "2026-12-29" })],
      wednesday,
    ),
    "1 TEAMS NEED PLAYERS • SUB 11U Knox Co., IN · Needed by Tue Dec 29",
  );
});

test("weekend labels follow Indiana time around Friday, Sunday, and the year boundary", () => {
  const thursdayNight = new Date("2027-01-01T04:30:00Z");
  const fridayMorning = new Date("2027-01-01T05:30:00Z");
  const sundayNight = new Date("2027-01-04T04:30:00Z");
  const mondayMorning = new Date("2027-01-04T05:30:00Z");

  assert.equal(neededSoonWeekendPhrase("2027-01-01", thursdayNight), "This weekend");
  assert.equal(neededSoonWeekendPhrase("2027-01-03", thursdayNight), "This weekend");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2027-01-02" }), thursdayNight), "This weekend · Sat Jan 2");
  assert.equal(neededSoonWeekendPhrase("2027-01-08", thursdayNight), "Next weekend");

  assert.equal(neededSoonWeekendPhrase("2027-01-01", fridayMorning), "This weekend");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2027-01-01" }), fridayMorning), "This weekend · Fri Jan 1");
  assert.equal(neededSoonWeekendPhrase("2027-01-08", fridayMorning), "Next weekend");

  assert.equal(neededSoonWeekendPhrase("2027-01-03", sundayNight), "This weekend");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2027-01-03" }), sundayNight), "This weekend · Sun Jan 3");
  assert.equal(neededSoonWeekendPhrase("2027-01-08", sundayNight), "Next weekend");

  assert.equal(neededSoonWeekendPhrase("2027-01-03", mondayMorning), null);
  assert.equal(neededSoonWeekendPhrase("2027-01-08", mondayMorning), "This weekend");
  assert.equal(neededSoonWeekendPhrase("2027-01-10", mondayMorning), "This weekend");
  assert.equal(neededSoonDateLabel(need({ neededBy: "2027-01-09" }), mondayMorning), "This weekend · Sat Jan 9");
  assert.equal(neededSoonWeekendPhrase("2027-01-15", mondayMorning), "Next weekend");
  assert.equal(
    tickerCopy(
      1,
      [need({ ageGroup: "11U", county: "Knox", state: "IN", fillIn: true, neededBy: "2027-01-02" })],
      thursdayNight,
    ),
    "1 TEAMS NEED PLAYERS • SUB 11U Knox Co., IN · This weekend",
  );
});

test("urgent homepage cards use a red date, SUB NEEDED badge, and left border class", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  const urgentFillIn = renderToStaticMarkup(
    <NeededSoonCard
      now={now}
      need={need({
        id: "sub",
        ageGroup: "11U",
        county: "Knox",
        state: "IN",
        fillIn: true,
        neededBy: "2026-12-26",
      })}
    />,
  );
  assert.match(urgentFillIn, /needed-soon-card is-urgent/);
  assert.match(urgentFillIn, /needed-soon-badge is-urgent/);
  assert.match(urgentFillIn, /SUB NEEDED/);
  assert.match(urgentFillIn, /needed-soon-date is-urgent/);
  assert.match(urgentFillIn, /This weekend · Sat Dec 26/);
  assert.doesNotMatch(urgentFillIn, />Fill-in</);

  const laterFillIn = renderToStaticMarkup(
    <NeededSoonCard now={now} need={need({ fillIn: true, neededBy: "2027-01-20" })} />,
  );
  assert.match(laterFillIn, />Fill-in</);
  assert.doesNotMatch(laterFillIn, /SUB NEEDED/);
  assert.doesNotMatch(laterFillIn, /is-urgent/);

  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /\.needed-soon-date\.is-urgent\{color:var\(--danger\);font-weight:800\}/);
  assert.match(css, /\.needed-soon-badge\.is-urgent\{background:var\(--danger\);color:var\(--white\)\}/);
  assert.match(css, /\.needed-soon-card\.is-urgent\{border-left:4px solid var\(--danger\)\}/);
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
