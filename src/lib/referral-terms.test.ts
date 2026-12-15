import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { LEGAL_VERSION } from "@/lib/legal";
import {
  CREDIT_CAP,
  CREDIT_EXPIRY_MONTHS,
  GIVE_CREDIT_NOTE,
  REFERRAL_HOLD_MS,
  REFERRAL_WINDOW_MS,
  SHARE_DISCLOSURE,
  SHARE_DISCLOSURE_NOTE,
  coachFacingCopyHasEric,
  giftCreditEmailText,
  inviteShareText,
} from "@/lib/referral-rules";

const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");
const start = terms.indexOf("## 8A. Coach Referral Program");
const end = terms.indexOf("## 9. Refunds");
const referral = terms.slice(start, end);
const DAY = 24 * 60 * 60 * 1000;

test("terms carry a Coach Referral Program section between fees and refunds", () => {
  assert.ok(start > 0 && end > start);
  assert.match(terms, /\*\*Last updated December 15, 2026\*\*/);
  assert.equal(LEGAL_VERSION, "2026-12-15b");
  assert.match(terms, /See Section 8A/);
});

test("terms state the same numbers the code enforces", () => {
  assert.match(referral, new RegExp(`within ${REFERRAL_WINDOW_MS / DAY} days`));
  assert.match(referral, new RegExp(`\\*\\*${REFERRAL_HOLD_MS / DAY} days\\*\\*`));
  assert.match(referral, new RegExp(`up to \\*\\*${CREDIT_CAP} banked credits\\*\\*`));
  assert.match(referral, new RegExp(`\\*\\*${CREDIT_EXPIRY_MONTHS} months after paid listings open\\*\\*`));
  assert.match(referral, new RegExp(`\\*\\*${CREDIT_EXPIRY_MONTHS} months after you gave it\\*\\*`));
  assert.match(referral, new RegExp(`first \\*\\*${FOUNDING_COACH_LIMIT}\\*\\*`));
});

test("terms cover the transfer, no-cash-value, tax, disclosure and abuse rules", () => {
  for (const phrase of [
    /no cash value/i,
    /can't take it back/,
    /one player, one time/,
    /Tax/i,
    /say plainly that you earn a free parent-season credit/,
    /Copy message/,
    /referring yourself/,
    /denied|deny/,
    /Never sends|never sends an invite/i,
    /first open Need/,
    /\*\*first Parent application\*\*/,
  ]) {
    assert.match(referral, phrase);
  }
});

test("terms never name a person or give an address", () => {
  assert.equal(coachFacingCopyHasEric(referral), false);
  assert.doesNotMatch(referral, /\bEric\b|O'Hair/);
  assert.doesNotMatch(referral, /\d{2,5}\s+[A-Z][a-z]+\s+(Street|St|Road|Rd|Ave|Avenue)\b/);
});

test("the Copy message text discloses the credit the coach earns", () => {
  const share = inviteShareText("https://player-pool.net/join?ref=coach-abcdefghjk");
  assert.ok(share.includes(SHARE_DISCLOSURE));
  assert.match(share, /I earn a free parent-season credit to give to a family/);
  assert.match(share, /no names or phone numbers shared/);
  assert.ok(share.endsWith("https://player-pool.net/join?ref=coach-abcdefghjk"));
  assert.match(SHARE_DISCLOSURE_NOTE, /Keep that line/);
});

test("the family gift email and form note cover a wrong or unwanted address", () => {
  assert.match(giftCreditEmailText(), /If you weren't expecting this, you can ignore it/);
  assert.match(giftCreditEmailText(), /No cash value/);
  assert.match(GIVE_CREDIT_NOTE, /gift link/);
});
