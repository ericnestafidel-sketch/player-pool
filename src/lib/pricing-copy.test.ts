import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { formatUsd, SEASON_PRICE_CENTS, YEARLY_PRICE_CENTS } from "@/lib/pricing";
import { INDY_FAQ } from "@/lib/indy-12u";

test("the post-launch rates are $25 a season and $60 for 12 months", () => {
  assert.equal(formatUsd(SEASON_PRICE_CENTS), "$25");
  assert.equal(formatUsd(YEARLY_PRICE_CENTS), "$60");
});

test("/pricing states the same post-launch rates as the Indianapolis 12U page", () => {
  const pricing = readFileSync("src/app/(public)/pricing/page.tsx", "utf8");
  assert.match(pricing, /formatUsd\(SEASON_PRICE_CENTS\)/);
  assert.match(pricing, /formatUsd\(YEARLY_PRICE_CENTS\)/);
  assert.match(pricing, /paid listings open/);
  assert.match(pricing, /memberships do not auto-renew/);
  const cost = INDY_FAQ.find((item) => item.question === "What does it cost?")!.answer;
  assert.ok(cost.includes("$25 a season or $60 for 12 months from activation"));
});
