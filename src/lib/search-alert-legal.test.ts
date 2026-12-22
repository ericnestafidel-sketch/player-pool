import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

test("privacy and terms disclose saved-search alerts and bounce logging without claiming lawyer review", () => {
  for (const doc of [privacy, terms]) {
    assert.match(doc, /saved-search alert|Saved-search alerts|standing alert/i);
    assert.match(doc, /one-click unsubscribe/);
    assert.match(doc, /notifications@player-pool.net/);
    assert.match(doc, /Player #/);
    assert.match(doc, /bounce/);
    assert.match(doc, /complain/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
  }
});
