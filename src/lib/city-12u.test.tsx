import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { metadata as chicagoMetadata } from "@/app/(public)/chicago-12u/page";
import { metadata as cincinnatiMetadata } from "@/app/(public)/cincinnati-12u/page";
import { City12uPage } from "@/components/city-12u-page";
import type { PublicNeed } from "@/lib/board";
import { countiesForState } from "@/lib/counties";
import {
  CHICAGO_12U,
  CHICAGO_COUNTIES,
  CINCINNATI_12U,
  CINCINNATI_COUNTIES,
  countCityNeeds,
  isCityCounty,
  launchCostCopy,
  selectCityNeeds,
} from "@/lib/city-12u";
import { homeFaqItems } from "@/lib/home-faq";
import { faqPageJsonLd } from "@/lib/seo";

function need(overrides: Partial<PublicNeed> = {}): PublicNeed {
  return {
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["AA"],
    county: "Cook",
    state: "IL",
    startsOn: "2027-03-06",
    endsOn: "2027-03-07",
    playersNeeded: 1,
    season: "Spring 2027",
    note: null,
    ...overrides,
  };
}

test("Chicago and Cincinnati counties are real and stay in their own state", () => {
  for (const name of CHICAGO_COUNTIES) assert.ok(countiesForState("IL").includes(name), name);
  for (const name of CINCINNATI_COUNTIES) assert.ok(countiesForState("OH").includes(name), name);
  assert.equal(CHICAGO_COUNTIES.length, 6);
  assert.equal(CINCINNATI_COUNTIES.length, 4);
  assert.equal(isCityCounty(CHICAGO_12U, "IL", "Lake County"), true);
  assert.equal(isCityCounty(CHICAGO_12U, "IN", "Lake"), false);
  assert.equal(isCityCounty(CINCINNATI_12U, "OH", "Hamilton"), true);
  assert.equal(isCityCounty(CINCINNATI_12U, "IN", "Hamilton"), false);
  assert.equal(isCityCounty(CINCINNATI_12U, "KY", "Boone"), false);
});

test("only 12U needs in the city counties are picked", () => {
  const rows = [
    need({ county: "Cook", startsOn: "2027-05-01" }),
    need({ county: "DuPage", startsOn: "2027-03-01" }),
    need({ state: "IN", county: "Lake", startsOn: "2027-02-01" }),
    need({ ageGroup: "11U", county: "Will" }),
    need({ county: "Kane" }),
    need({ county: "McHenry", startsOn: "2027-04-01" }),
    need({ county: "Will", startsOn: "2027-03-15" }),
    need({ county: "Lake", startsOn: "2027-06-01" }),
  ];
  assert.equal(countCityNeeds(CHICAGO_12U, rows), 6);
  assert.equal(selectCityNeeds(CHICAGO_12U, rows).length, 5);
  const cincinnati = selectCityNeeds(CINCINNATI_12U, [
    need({ state: "OH", county: "Hamilton" }),
    need({ state: "OH", county: "Boone" }),
    need({ state: "KY", county: "Boone" }),
    need({ state: "IN", county: "Hamilton" }),
  ]);
  assert.equal(cincinnati.length, 1);
  assert.equal(cincinnati[0]?.county, "Hamilton");
});

test("city pages are indexable, have one h1, and do not claim Kentucky or name a team", () => {
  for (const meta of [chicagoMetadata, cincinnatiMetadata]) {
    assert.deepEqual(meta.robots, { index: true, follow: true });
    assert.equal(meta.alternates?.canonical === "/chicago-12u" || meta.alternates?.canonical === "/cincinnati-12u", true);
    const og = meta.openGraph;
    assert.equal(og?.siteName, "Player Pool");
    assert.ok(meta.twitter && "card" in meta.twitter && meta.twitter.card === "summary_large_image");
  }
  assert.deepEqual(chicagoMetadata.title, { absolute: CHICAGO_12U.absoluteTitle });
  assert.deepEqual(cincinnatiMetadata.title, { absolute: CINCINNATI_12U.absoluteTitle });
  const html = renderToStaticMarkup(
    <City12uPage
      city={CINCINNATI_12U}
      needs={[need({ state: "OH", county: "Clermont", positions: ["Catcher"] })]}
      openCount={1}
      signupStatus="closed"
    />,
  );
  assert.equal((html.match(/<h1/g) ?? []).length, 1);
  assert.match(html, /Cincinnati 12U Baseball: Find a Sub,/);
  assert.match(html, /Clermont Co\., OH/);
  assert.match(html, /Catcher|>C</);
  assert.match(html, /Hamilton, Butler, Warren, and Clermont counties in Ohio/);
  assert.doesNotMatch(html, /Kentucky|\bKY\b/);
  assert.match(html, /first 100 players/);
  assert.match(html, /May 31, 2027/);
  assert.equal(html.includes("Storm"), false);
  assert.match(launchCostCopy(), /May 31, 2027/);
  const faq = faqPageJsonLd(CINCINNATI_12U.faq);
  assert.equal(faq.mainEntity.length, CINCINNATI_12U.faq.length);
  assert.equal(faq.mainEntity[0]?.acceptedAnswer.text, CINCINNATI_12U.faq[0]?.answer);
  assert.doesNotMatch(JSON.stringify(faq), /Kentucky/);
});

test("homepage FAQ schema repeats the visible answers", () => {
  const items = homeFaqItems();
  const ld = faqPageJsonLd(items);
  ld.mainEntity.forEach((entry, index) => {
    assert.equal(entry.name, items[index]?.question);
    assert.equal(entry.acceptedAnswer.text, items[index]?.answer);
  });
  assert.match(items.map((item) => item.answer).join(" "), /May 31, 2027/);
});
