import assert from "node:assert/strict";
import test from "node:test";
import { countiesForState } from "@/lib/counties";
import { filterCountiesForState, isCountyInState } from "@/lib/county-typeahead";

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

test("changing state refilters counties and never offers another state's list", () => {
  const afterSwitch = filterCountiesForState("OH", "Hamilton");
  assert.deepEqual(afterSwitch, ["Hamilton"]);
  assert.equal(filterCountiesForState("IN", "").includes("Cuyahoga"), false);
  assert.equal(filterCountiesForState("OH", "").includes("Marion"), true);
  assert.equal(filterCountiesForState("IL", "").length, 102);
  assert.equal(filterCountiesForState("OH", "").length, 88);
});
