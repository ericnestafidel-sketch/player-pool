import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

test("privacy and terms disclose filled-check emails and 24-hour reply reminders", () => {
  for (const doc of [privacy, terms]) {
    assert.match(doc, /48 hours/);
    assert.match(doc, /24 hours/);
    assert.match(doc, /notifications@player-pool.net/);
    assert.match(doc, /Player #/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
  }
  assert.match(privacy, /Silence does not archive the Need/);
  assert.match(terms, /Silence does not archive the Need/);
  assert.match(privacy, /at most once per conversation/);
  assert.match(terms, /at most once per conversation/);
});
