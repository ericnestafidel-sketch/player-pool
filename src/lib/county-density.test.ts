import assert from "node:assert/strict";
import test from "node:test";
import {
  countyDensityPlace,
  countyDensityRows,
  countyDensityStrip,
  topCountyDensity,
} from "@/lib/county-density";

type Need = { county: string | null; state: string; teamName?: string; coachName?: string; town?: string };

function needs(rows: Need[]): Need[] {
  return rows;
}

function repeat(county: string, state: string, count: number, extra: Partial<Need> = {}): Need[] {
  return Array.from({ length: count }, () => ({ county, state, ...extra }));
}

test("Cook and Cook County group as one county and render with County", () => {
  const rows = countyDensityRows(
    needs([
      { county: "Cook", state: "IL" },
      { county: "Cook County", state: "IL" },
      { county: "cook co.", state: "il" },
      { county: "St. Joseph", state: "IN" },
      { county: "Saint Joseph County", state: "IN" },
    ]),
  );
  assert.equal(rows.length, 2);
  const cook = rows.find((row) => row.state === "IL");
  const joseph = rows.find((row) => row.state === "IN");
  assert.equal(cook?.county, "Cook");
  assert.equal(cook?.openings, 3);
  assert.equal(joseph?.county, "St. Joseph");
  assert.equal(joseph?.openings, 2);
  assert.equal(countyDensityPlace("Cook", "IL"), "Cook County, IL");
  assert.equal(countyDensityPlace("Cook County", "IL"), "Cook County, IL");
  assert.equal(countyDensityPlace("St. Joseph", "IN"), "St. Joseph County, IN");
  assert.equal(countyDensityPlace("Saint Joseph Co.", "IN"), "St. Joseph County, IN");
});

test("only counties with 2 or more open Needs qualify", () => {
  const ranked = topCountyDensity(
    needs([
      ...repeat("Cook", "IL", 4),
      ...repeat("Allen", "OH", 2),
      ...repeat("Will", "IL", 1),
      ...repeat("Lake", "IN", 1),
    ]),
  );
  assert.deepEqual(
    ranked.map((row) => row.county + "," + row.state + "," + row.openings),
    ["Cook,IL,4", "Allen,OH,2"],
  );
});

test("the strip keeps the top 5 counties by open Need count", () => {
  const ranked = topCountyDensity(
    needs([
      ...repeat("Cook", "IL", 9),
      ...repeat("Allen", "OH", 8),
      ...repeat("St. Joseph", "IN", 7),
      ...repeat("Marion", "IN", 6),
      ...repeat("Hamilton", "IN", 5),
      ...repeat("DuPage", "IL", 4),
      ...repeat("Franklin", "OH", 3),
    ]),
  );
  assert.equal(ranked.length, 5);
  assert.deepEqual(
    ranked.map((row) => row.county),
    ["Cook", "Allen", "St. Joseph", "Marion", "Hamilton"],
  );
});

test("ties break alphabetically by county, then state", () => {
  const ranked = topCountyDensity(
    needs([
      ...repeat("Marion", "IN", 3),
      ...repeat("Boone", "IL", 3),
      ...repeat("Boone", "IN", 3),
      ...repeat("Allen", "OH", 3),
    ]),
  );
  assert.deepEqual(
    ranked.map((row) => row.county + ", " + row.state),
    ["Allen, OH", "Boone, IL", "Boone, IN", "Marion, IN"],
  );
});

test("the strip uses the exact County, ST — N openings format", () => {
  const strip = countyDensityStrip(
    needs([...repeat("Cook", "IL", 9), ...repeat("St. Joseph", "IN", 3)]),
  );
  assert.equal(strip, "Cook County, IL — 9 openings · St. Joseph County, IN — 3 openings");
});

test("the strip is hidden when 0 or 1 county qualifies", () => {
  assert.equal(countyDensityStrip([]), null);
  assert.equal(countyDensityStrip(repeat("Cook", "IL", 9)), null);
  assert.equal(
    countyDensityStrip(needs([...repeat("Cook", "IL", 4), ...repeat("Will", "IL", 1), ...repeat("Lake", "IN", 1)])),
    null,
  );
  assert.equal(
    countyDensityStrip(needs([...repeat("Cook", "IL", 1), ...repeat("Allen", "OH", 1)])),
    null,
  );
});

test("unrecognized places and blank counties are left out of the strip", () => {
  const strip = countyDensityStrip(
    needs([
      ...repeat("Cook", "IL", 2),
      ...repeat("Allen", "OH", 2),
      { county: "Chicago", state: "IL" },
      { county: "Fishers", state: "IN" },
      { county: null, state: "IN" },
      { county: "  ", state: "OH" },
    ]),
  );
  assert.equal(strip, "Allen County, OH — 2 openings · Cook County, IL — 2 openings");
});

test("the strip never includes coach, team, or town names", () => {
  const strip = countyDensityStrip(
    needs([
      ...repeat("Cook", "IL", 3, { teamName: "Storm", coachName: "Jane Coach", town: "Chicago" }),
      ...repeat("Allen", "OH", 2, { teamName: "Thunder", coachName: "Pat Coach", town: "Lima" }),
    ]),
  );
  assert.equal(strip, "Cook County, IL — 3 openings · Allen County, OH — 2 openings");
  assert.ok(strip);
  for (const banned of ["Storm", "Thunder", "Jane", "Pat", "Coach", "Chicago", "Lima", "team"]) {
    assert.equal(strip.toLowerCase().includes(banned.toLowerCase()), false, banned);
  }
});
