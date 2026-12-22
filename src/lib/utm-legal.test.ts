import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { UTM_COOKIE, UTM_COOKIE_MAX_AGE } from "@/lib/utm";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

test("privacy and terms disclose first-touch UTM attribution without claiming lawyer review", () => {
  for (const doc of [privacy, terms]) {
    assert.match(doc, /utm_source/);
    assert.match(doc, /utm_medium/);
    assert.match(doc, /utm_campaign/);
    assert.match(doc, /utm_content/);
    assert.match(doc, /utm_term/);
    assert.match(doc, /landing page/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
  }
  assert.ok(privacy.includes("`" + UTM_COOKIE + "`"));
  assert.equal(UTM_COOKIE_MAX_AGE / (60 * 60 * 24), 60);
  assert.match(privacy, /lasts \*\*60 days\*\*/);
  assert.match(privacy, /never include a child's name, email, phone, town, or Player #/);
  assert.match(privacy, /If the Pixel ID is not set, we do not load the pixel/);
});
