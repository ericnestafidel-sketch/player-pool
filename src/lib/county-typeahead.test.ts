import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { countiesForState } from "@/lib/counties";
import {
  COUNTY_PICK_FROM_LIST,
  filterCountiesForState,
  isCountyInState,
  resolveTypedCounty,
} from "@/lib/county-typeahead";

test("county type-ahead stays inside the chosen state and matches typed names", () => {
  const indiana = filterCountiesForState("IN", "");
  assert.equal(indiana.length, 92);
  assert.deepEqual(indiana, countiesForState("IN"));
  assert.equal(indiana.includes("Hamilton"), true);
  assert.equal(indiana.includes("Cook"), false);

  const ham = filterCountiesForState("IN", "ham");
  assert.deepEqual(ham, ["Hamilton"]);

  const countyWord = filterCountiesForState("IN", "Hamilton County");
  assert.deepEqual(countyWord, ["Hamilton"]);

  const illinoisHam = filterCountiesForState("IL", "ham");
  assert.equal(illinoisHam.includes("Hamilton"), true);
  assert.equal(illinoisHam.includes("Cook"), false);

  const ohio = filterCountiesForState("OH", "ham");
  assert.equal(ohio.includes("Hamilton"), true);

  assert.deepEqual(filterCountiesForState("IN", "xyzzy"), []);
  assert.deepEqual(filterCountiesForState("", "ham"), []);
  assert.equal(filterCountiesForState("CA", "los angeles").includes("Los Angeles"), true);
  assert.equal(filterCountiesForState("IN", "los angeles").includes("Los Angeles"), false);

  const saint = filterCountiesForState("IN", "st j");
  assert.equal(saint.includes("St. Joseph"), true);
  assert.equal(filterCountiesForState("IN", "joseph").includes("St. Joseph"), true);
  assert.equal(filterCountiesForState("IN", "saint joseph").includes("St. Joseph"), true);

  assert.equal(isCountyInState("IN", "Hamilton"), true);
  assert.equal(isCountyInState("IN", "Cook"), false);
  assert.equal(isCountyInState("IL", "Cook"), true);
});

test("typed county text resolves on submit without a suggestion tap", () => {
  assert.equal(resolveTypedCounty("IN", "Montgomery"), "Montgomery");
  assert.equal(resolveTypedCounty("IN", "montgomery"), "Montgomery");
  assert.equal(resolveTypedCounty("IN", "Montgomery County"), "Montgomery");
  assert.equal(resolveTypedCounty("IN", "montgomery county"), "Montgomery");
  assert.equal(resolveTypedCounty("OH", "Mont"), "Montgomery");
  assert.equal(resolveTypedCounty("IN", "Mont"), "Montgomery");
  assert.equal(resolveTypedCounty("CA", "Los Angeles"), "Los Angeles");
  assert.equal(resolveTypedCounty("IN", "Mo"), null);
  assert.equal(resolveTypedCounty("IN", "xyzzy"), null);
  assert.equal(resolveTypedCounty("IN", ""), null);
  assert.equal(COUNTY_PICK_FROM_LIST, "Pick your county from the list");
});

test("county type-ahead never silently clears typed text and Continue resolves before validation", () => {
  const typeahead = readFileSync(path.join(process.cwd(), "src/components/county-typeahead.tsx"), "utf8");
  const screen1 = readFileSync(path.join(process.cwd(), "src/components/parent-draft-screen1.tsx"), "utf8");
  assert.doesNotMatch(typeahead, /setTimeout/);
  assert.doesNotMatch(typeahead, /setQuery\(""\)/);
  assert.match(typeahead, /resolveTypedCounty/);
  assert.match(typeahead, /resolveTyped/);
  assert.match(screen1, /countyRef\.current\?\.resolveTyped\(\)/);
  assert.match(screen1, /COUNTY_PICK_FROM_LIST/);
  assert.match(screen1, /openSuggestions/);
  assert.match(screen1, /countyRef\.current\?\.reveal\(\)/);
  assert.match(typeahead, /scrollIntoView/);
  assert.match(screen1, /onPointerDownCapture/);
  assert.match(screen1, /error=\{errors\.county\}/);
  assert.match(typeahead, /error \? <p className="field-error">\{error\}<\/p>/);
});

test("changing state refilters counties and never offers another state's list", () => {
  const afterSwitch = filterCountiesForState("OH", "Hamilton");
  assert.deepEqual(afterSwitch, ["Hamilton"]);
  assert.equal(filterCountiesForState("IN", "").includes("Cuyahoga"), false);
  assert.equal(filterCountiesForState("OH", "").includes("Marion"), true);
  assert.equal(filterCountiesForState("IL", "").length, 102);
  assert.equal(filterCountiesForState("OH", "").length, 88);
});
