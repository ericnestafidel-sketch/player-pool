import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Indy12uNeeds } from "@/components/indy-12u-needs";
import type { PublicNeed } from "@/lib/board";
import { IndyNightHero } from "@/components/indy-night-hero";
import {
  countIndianapolis12uNeeds,
  INDY_FAQ,
  INDY_METRO_COUNTIES,
  indyFaqJsonLd,
  indyOpenCountLabel,
  isIndyMetroCounty,
  jsonLdScript,
  PERFECT_GAME_FACT,
  selectIndianapolis12uNeeds,
} from "@/lib/indy-12u";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { metadata as hubMetadata } from "@/app/(public)/indianapolis-12u/page";
import { metadata as guestMetadata } from "@/app/(public)/guest-players/page";
import { boardPageMetadata } from "@/app/(private)/board/page";

function need(overrides: Partial<PublicNeed> = {}): PublicNeed {
  return {
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    county: "Marion",
    state: "IN",
    startsOn: "2027-03-06",
    endsOn: "2027-03-07",
    playersNeeded: 1,
    season: "Spring 2027",
    note: null,
    ...overrides,
  };
}

test("all nine metro counties match, with or without County, and only in Indiana", () => {
  for (const name of INDY_METRO_COUNTIES) {
    assert.equal(isIndyMetroCounty("IN", name), true, name);
    assert.equal(isIndyMetroCounty("IN", name + " County"), true, name);
    assert.equal(isIndyMetroCounty("in", name.toLowerCase() + " co."), true, name);
    assert.equal(isIndyMetroCounty("IL", name), false, "Illinois " + name);
    assert.equal(isIndyMetroCounty("OH", name), false, "Ohio " + name);
  }
  assert.equal(INDY_METRO_COUNTIES.length, 9);
  assert.equal(isIndyMetroCounty("IN", "Montgomery"), false);
  assert.equal(isIndyMetroCounty("IN", "Marionette"), false);
  assert.equal(isIndyMetroCounty("IN", null), false);
});

test("only 12U Needs in the metro are picked, soonest start first, at most five", () => {
  const picked = selectIndianapolis12uNeeds([
    need({ startsOn: "2027-05-01", endsOn: "2027-05-02", county: "Hamilton County" }),
    need({ startsOn: "2027-03-01", endsOn: "2027-03-02", county: "Boone" }),
    need({ ageGroup: "11U", startsOn: "2027-02-01" }),
    need({ ageGroup: "12U+", startsOn: "2027-02-01" }),
    need({ county: "Montgomery", startsOn: "2027-02-01" }),
    need({ state: "IL", county: "Marion", startsOn: "2027-02-01" }),
    need({ county: null, startsOn: "2027-02-01" }),
    need({ startsOn: "2027-04-01", endsOn: "2027-04-02", county: "Madison" }),
    need({ startsOn: "2027-03-15", endsOn: "2027-03-16", county: "Johnson" }),
    need({ startsOn: "2027-03-20", endsOn: "2027-03-21", county: "Shelby" }),
    need({ startsOn: "2027-06-01", endsOn: "2027-06-02", county: "Morgan" }),
  ]);
  assert.equal(picked.length, 5);
  assert.deepEqual(
    picked.map((item) => item.startsOn),
    ["2027-03-01", "2027-03-15", "2027-03-20", "2027-04-01", "2027-05-01"],
  );
  assert.deepEqual(selectIndianapolis12uNeeds([]), []);
});

test("the Indianapolis count includes needs past the five-card limit, and zero stays an opening", () => {
  const rows = [
    need({ county: "Marion" }),
    need({ county: "Hamilton" }),
    need({ county: "Hendricks" }),
    need({ county: "Johnson" }),
    need({ county: "Boone" }),
    need({ county: "Madison" }),
    need({ ageGroup: "11U", county: "Marion" }),
    need({ state: "IL", county: "Marion" }),
  ];
  assert.equal(countIndianapolis12uNeeds(rows), 6);
  assert.equal(selectIndianapolis12uNeeds(rows).length, 5);
  assert.equal(indyOpenCountLabel(0), "No open 12U needs yet — be the first one parents see");
  assert.equal(indyOpenCountLabel(1), "1 open 12U need in Indianapolis right now");
  assert.equal(indyOpenCountLabel(6), "6 open 12U needs in Indianapolis right now");
  assert.equal(indyOpenCountLabel(Number.NaN), indyOpenCountLabel(0));
  assert.equal(
    PERFECT_GAME_FACT,
    "Perfect Game has been sharing Player Pool with teams registered for their 2027 events.",
  );
});

test("the night hero shows the real count, trust row, and no Perfect Game logo", () => {
  const empty = renderToStaticMarkup(<IndyNightHero openCount={0} />);
  for (const text of [
    "Indianapolis 12U Baseball: Find a Sub, ",
    "Fill an Open Spot",
    "No open 12U needs yet — be the first one parents see",
    "See open spots in Indiana",
    'href="/board?state=IN"',
    "Hand-approved coaches",
    "Anonymous Player #s",
    "Messages stay in-app",
    "no name, no town, no phone number shared",
    "night-board",
  ]) {
    assert.ok(empty.includes(text), text);
  }
  assert.equal(empty.includes("<img"), false);
  assert.equal(empty.includes("0 open"), false);
  const live = renderToStaticMarkup(<IndyNightHero openCount={2} />);
  assert.ok(live.includes("2 open 12U needs in Indianapolis right now"));
  assert.equal(live.includes("be the first one parents see"), false);
});

test("the empty state is the exact honest copy with both buttons and no Need cards", () => {
  const html = renderToStaticMarkup(<Indy12uNeeds needs={[]} signupStatus="open" />);
  for (const text of [
    "No open 12U spots posted in the Indianapolis area right now.",
    "Coaches: post yours free and be the first one parents see. Parents: list your player and coaches searching for a 12U player will find them.",
    "Post an open spot free",
    "List your player",
    'href="/sign-up?ref=seo-indy12u"',
    'href="/coach/sign-up"',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("Sign in to apply"));
  assert.ok(!/\d+ open/.test(html), "no count");
});

test("live Needs render as public cards with Sign in to apply and a link to the Indiana board", () => {
  const html = renderToStaticMarkup(
    <Indy12uNeeds needs={[need({ county: "Hamilton", note: "Need a catcher." })]} signupStatus="open" />,
  );
  for (const text of ["12U", "USSSA AA", "Hamilton Co., IN", "1 PLAYER NEEDED", "Spring 2027", "Need a catcher.", "Sign in to apply", "List my player", 'href="/sign-up?ref=seo-indy12u"', 'href="/board?state=IN"', "See all open spots in Indiana"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("No open 12U spots"));
  assert.ok(!html.toLowerCase().includes("team"), "no team identity");
});

test("the parent button follows the sign-up status", () => {
  assert.ok(renderToStaticMarkup(<Indy12uNeeds needs={[]} signupStatus="full" />).includes("Player sign-ups are full for now"));
});

test("FAQPage JSON-LD repeats the visible FAQ word for word and cannot close its script tag", () => {
  const ld = indyFaqJsonLd();
  assert.equal(ld["@type"], "FAQPage");
  assert.equal(ld.mainEntity.length, INDY_FAQ.length);
  ld.mainEntity.forEach((entry, index) => {
    assert.equal(entry.name, INDY_FAQ[index]!.question);
    assert.equal(entry.acceptedAnswer.text, INDY_FAQ[index]!.answer);
  });
  assert.ok(!jsonLdScript({ text: "</script><b>" }).includes("<"));
  assert.deepEqual(JSON.parse(jsonLdScript(ld)), ld);
});

test("FAQ copy keeps 8U-17U and county-only language, with no named person or Perfect Game logo", () => {
  const text = INDY_FAQ.map((item) => item.question + " " + item.answer).join(" ");
  assert.match(text, /8U–17U/);
  assert.doesNotMatch(text, /Eric|O'Hair|9U|18U/);
});

test("both new pages are indexable with their own canonical, exact titles, and are in the sitemap and robots allow list", () => {
  const hub = hubMetadata;
  const guest = guestMetadata;
  assert.deepEqual(hub.robots, { index: true, follow: true });
  assert.deepEqual(guest.robots, { index: true, follow: true });
  assert.deepEqual(hub.title, { absolute: "Indianapolis 12U Baseball — Find a Sub or Fill an Open Spot | Player Pool" });
  assert.deepEqual(guest.title, { absolute: "How Guest Players and Subs Work in Travel Baseball | Player Pool" });
  assert.equal(hub.alternates?.canonical, "/indianapolis-12u");
  assert.equal(guest.alternates?.canonical, "/guest-players");
  assert.equal(
    hub.description,
    "Need a 12U player in the Indianapolis area, or have a player looking for a team or a few tournaments? Player Pool connects travel coaches and families — free for coaches, no names or phone numbers shared.",
  );
  assert.equal(
    guest.description,
    "What a guest player is, how subbing for another travel team works, and how to find a team that needs one more — or a player who wants a few tournaments, not a full season.",
  );
  const urls = sitemap().map((entry) => entry.url);
  assert.ok(urls.includes("https://player-pool.net/indianapolis-12u"));
  assert.ok(urls.includes("https://player-pool.net/guest-players"));
  const rules = robots();
  const rule = Array.isArray(rules.rules) ? rules.rules[0] : rules.rules;
  assert.ok(rule?.allow?.includes("/indianapolis-12u"));
  assert.ok(rule?.allow?.includes("/guest-players"));
  assert.equal((rule?.disallow as string[]).includes("/indianapolis-12u"), false);
  assert.equal((rule?.disallow as string[]).includes("/board"), false);
  assert.ok(rule?.allow?.includes("/board"));
});

test("/board is indexable with one canonical and the open-needs count in the description", () => {
  const meta = boardPageMetadata(4);
  assert.deepEqual(meta.robots, { index: true, follow: true });
  assert.deepEqual(meta.title, {
    absolute: "Travel Baseball Roster Openings — Coach Needs Board IN IL OH | Player Pool",
  });
  assert.equal(meta.alternates?.canonical, "/board");
  assert.match(String(meta.description), /4 open needs/);
  assert.equal(boardPageMetadata(1).description?.includes("1 open need"), true);
  assert.equal(boardPageMetadata(0).description?.includes("0 open needs"), true);
});
