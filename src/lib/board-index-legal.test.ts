import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { LEGAL_VERSION } from "@/lib/legal";

const root = process.cwd();
const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");

test("privacy and terms say the public Needs board is indexed without identifiers", () => {
  assert.equal(LEGAL_VERSION, "2026-12-24");
  assert.match(privacy, /\*\*Last updated December 24, 2026\*\*/);
  assert.match(terms, /\*\*Last updated December 24, 2026\*\*/);
  for (const doc of [privacy, terms]) {
    assert.match(doc, /search engines may index it/);
    assert.match(doc, /count of open Needs/);
    assert.match(doc, /age group, positions, county, and state/);
    assert.match(doc, /does not show a team name, a coach's name, a town, or contact details|never shows a team name, a coach's name, a town, or contact details/);
    assert.doesNotMatch(doc, /told not to index|not in our sitemap/);
    assert.doesNotMatch(doc.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
  }
});

test("privacy and terms cover staff posting and reassignment of a Need", () => {
  for (const doc of [privacy, terms]) {
    assert.match(doc, /post a Need on an approved Coach's behalf/);
    assert.match(doc, /reassign a Need/);
    assert.match(doc, /relay message threads/);
    assert.match(doc, /approved Coach it belongs to/);
  }
  assert.match(privacy, /posted by staff on another Coach's account/);
  assert.match(terms, /who is not approved/);
});
