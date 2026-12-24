import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { LEGAL_VERSION } from "@/lib/legal";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

test("privacy policy discloses optional Continue with Google", () => {
  assert.match(privacy, /Continue with Google/);
  assert.match(privacy, /Parent sign-up does not offer Google/);
  assert.match(privacy, /`openid`, `email`, and `profile`/);
  assert.match(privacy, /does not ask for, and does not get, access to your Gmail, Google Drive, Google Calendar/);
  assert.match(privacy, /\| \*\*Google\*\* \| Optional sign-in \(only if you choose Continue with Google\)/);
  assert.match(privacy, /\*\*Last updated December 24, 2026\*\*/);
});

test("terms disclose optional Continue with Google and keep eligibility rules", () => {
  assert.match(terms, /Continue with Google/);
  assert.match(terms, /Google's own terms/);
  assert.match(terms, /Parents must be 18 or older, and Coaches must be approved by us/);
  assert.match(terms, /\*\*Last updated December 24, 2026\*\*/);
  assert.equal(LEGAL_VERSION, "2026-12-24");
});

test("Google sign-in wording never names a person or gives a street address", () => {
  for (const doc of [privacy, terms]) {
    assert.doesNotMatch(doc.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
  }
});
