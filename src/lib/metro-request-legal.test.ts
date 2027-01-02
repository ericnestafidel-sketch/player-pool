import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { LEGAL_VERSION } from "@/lib/legal";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

test("privacy and terms cover the Request Your Metro waitlist without claiming lawyer review", () => {
  assert.equal(LEGAL_VERSION, "2027-01-02");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /Request Your Metro/);
    assert.match(doc, /25 coach requests or 50 parent requests/);
    assert.match(doc, /do not promise a date|We do not promise a date/);
    assert.match(doc, /child's name, age|child's name, age, birth year/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
    assert.match(doc, /\[DMCA AGENT PHONE\]|Privacy Policy/);
  }
  assert.match(privacy, /Public pages show metro counts only, never emails or names/);
  assert.match(privacy, /do not send the waitlist email or metro to Meta/);
  assert.match(privacy, /does not create an account/);
  assert.match(privacy, /utm_source/);
  assert.match(privacy, /misrouted/);
  assert.match(privacy, /no account was created/);
  assert.match(terms, /does not create an account/);
  assert.match(terms, /no account was created/);
  assert.match(terms, /\[DMCA AGENT PHONE\]/);
  assert.doesNotMatch(privacy.replace(/Coach Eric LLC/g, ""), /\bEric\b|O'Hair/);
  assert.doesNotMatch(
    terms.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""),
    /\bEric\b|O'Hair/,
  );
});
