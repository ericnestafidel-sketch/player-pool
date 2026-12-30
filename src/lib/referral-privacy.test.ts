import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { COACH_INVITE_COOKIE, REFERRAL_WINDOW_MS } from "@/lib/referral-rules";
import { SIGNUP_SOURCE_COOKIE, SOURCE_COOKIE_MAX_AGE } from "@/lib/signup-source";
import { LEGAL_VERSION } from "@/lib/legal";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const DAY = 24 * 60 * 60 * 1000;

test("privacy policy is dated December 30, 2026 and the stored legal version is current", () => {
  assert.match(privacy, /\*\*Last updated December 30, 2026\*\*/);
  assert.equal(LEGAL_VERSION, "2026-12-30");
});

test("privacy policy describes the invite cookie with its real name and 30-day life", () => {
  assert.ok(privacy.includes("`" + COACH_INVITE_COOKIE + "`"));
  assert.equal(REFERRAL_WINDOW_MS / DAY, 30);
  assert.match(privacy, /lasts \*\*30 days\*\*/);
  assert.match(privacy, /HTTP-only/);
  assert.match(privacy, /\/join\?ref=coach-/);
});

test("privacy policy covers the signup source cookie", () => {
  assert.ok(privacy.includes("`" + SIGNUP_SOURCE_COOKIE + "`"));
  assert.equal(SOURCE_COOKIE_MAX_AGE / (60 * 60 * 24), 30);
  for (const tag of ["pg", "seo-indy12u", "seo-guest"]) assert.ok(privacy.includes(tag), tag);
});

test("privacy policy covers referral records, the event log, and gift-link credits", () => {
  for (const phrase of [
    /### 6B\. Coach Referral Program/,
    /can't be changed/,
    /append-only log/,
    /blocks editing or deleting/,
    /one-time gift link/,
    /keep no family email/,
    /Account deletion/,
    /removed if the Coach account they belong to is removed/,
    /first Parent application/,
  ]) {
    assert.match(privacy, phrase);
  }
  assert.doesNotMatch(privacy, /If you give a credit to a family by email/);
});

test("privacy policy never names a person or gives a street address", () => {
  assert.doesNotMatch(privacy.replace(/Coach Eric LLC/g, ""), /\bEric\b|O'Hair/);
  assert.doesNotMatch(privacy, /\d{2,5}\s+[A-Z][a-z]+\s+(Street|St|Road|Rd|Ave|Avenue)\b/);
});

test("privacy policy discloses Vercel Web Analytics and no longer claims no analytics trackers", () => {
  assert.doesNotMatch(privacy, /don't use advertising cookies, analytics trackers/);
  assert.match(privacy, /\*\*Page views \(Vercel Web Analytics\):\*\*/);
  assert.match(privacy, /doesn't set tracking cookies and doesn't track you across other websites/);
  assert.match(privacy, /pp_utm/);
  assert.match(privacy, /utm_content/);
  assert.match(privacy, /never include a child's name, email, phone, town, or Player #/);
  assert.doesNotMatch(privacy, /We don't use advertising cookies or social media pixels/);
  assert.match(privacy, /\| \*\*Vercel\*\* \| Hosts the website and provides Vercel Web Analytics \|/);
});
