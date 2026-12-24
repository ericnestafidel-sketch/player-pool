import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AFFILIATE_COOKIE_MAX_AGE,
  CANONICAL_AFFILIATE_LINKS,
  NEED_VERIFY_CENTS,
  PLAYER_VERIFY_CENTS,
  affiliateReport,
  affiliateTouchFromUrl,
  canMarkPayoutMonth,
  creatorDigestDelivery,
  digestBody,
  digestHasPersonalData,
  needPayoutDecision,
  parseAffiliateCookie,
  playerPayoutDecision,
  resolveAffiliateTouch,
  serializeAffiliateCookie,
  type AffiliateLedgerRow,
} from "@/lib/affiliate";

const NOW = new Date("2026-12-15T18:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

function player(partial: Partial<Parameters<typeof playerPayoutDecision>[0]> = {}) {
  return {
    state: "IN",
    ageGroup: "12U",
    test: false,
    duplicate: false,
    createdAt: new Date(NOW.getTime() - 14 * DAY),
    deletedAt: null,
    alreadyVerified: false,
    ...partial,
  };
}

test("canonical creator links store the exact source and campaign", () => {
  const bucket = affiliateTouchFromUrl(CANONICAL_AFFILIATE_LINKS.bucketMom, NOW);
  const travel = affiliateTouchFromUrl(CANONICAL_AFFILIATE_LINKS.travelDads, NOW);
  assert.equal(bucket?.source, "bucket-mom");
  assert.equal(bucket?.medium, "affiliate");
  assert.equal(bucket?.campaign, "launch-dec13");
  assert.equal(travel?.source, "travel-dads");
  assert.equal(travel?.campaign, "launch-dec13");
  assert.equal(bucket?.landedAt, NOW.toISOString());
});

test("a visit with no affiliate medium is unattributed", () => {
  assert.equal(affiliateTouchFromUrl("https://player-pool.net/", NOW), null);
  assert.equal(affiliateTouchFromUrl("https://player-pool.net/?utm_source=bucket-mom&utm_medium=social", NOW), null);
  assert.equal(affiliateTouchFromUrl("https://player-pool.net/?utm_medium=affiliate", NOW), null);
});

test("first affiliate touch wins for 90 days and a later link does not replace it", () => {
  assert.equal(AFFILIATE_COOKIE_MAX_AGE, 60 * 60 * 24 * 90);
  const first = affiliateTouchFromUrl(CANONICAL_AFFILIATE_LINKS.bucketMom, NOW);
  const second = affiliateTouchFromUrl(CANONICAL_AFFILIATE_LINKS.travelDads, new Date(NOW.getTime() + DAY));
  const kept = resolveAffiliateTouch(first, second);
  assert.equal(kept.setCookie, false);
  assert.equal(kept.cookie?.source, "bucket-mom");
  assert.equal(kept.cookie?.campaign, "launch-dec13");
  const fresh = resolveAffiliateTouch(null, second);
  assert.equal(fresh.setCookie, true);
  assert.equal(fresh.cookie?.source, "travel-dads");
  const roundTrip = parseAffiliateCookie(serializeAffiliateCookie(kept.cookie!));
  assert.equal(roundTrip?.source, "bucket-mom");
  assert.equal(roundTrip?.campaign, "launch-dec13");
});

test("a player verifies once at day 14, and test, duplicate, and early delete never verify", () => {
  assert.equal(playerPayoutDecision(player(), NOW), "verified");
  assert.equal(playerPayoutDecision(player({ createdAt: new Date(NOW.getTime() - 13 * DAY) }), NOW), "pending");
  assert.equal(playerPayoutDecision(player({ test: true }), NOW), "ineligible");
  assert.equal(playerPayoutDecision(player({ duplicate: true }), NOW), "ineligible");
  assert.equal(
    playerPayoutDecision(player({ deletedAt: new Date(NOW.getTime() - 1 * DAY) }), NOW),
    "ineligible",
  );
  const lived = player({
    deletedAt: new Date(NOW.getTime() + DAY),
    createdAt: new Date(NOW.getTime() - 20 * DAY),
  });
  assert.equal(playerPayoutDecision(lived, NOW), "verified");
  assert.equal(playerPayoutDecision({ ...lived, alreadyVerified: true, deletedAt: new Date(NOW.getTime() + 30 * DAY) }, NOW), "verified");
  assert.equal(playerPayoutDecision(player({ state: "KY" }), NOW), "ineligible");
  assert.equal(playerPayoutDecision(player({ ageGroup: "18U" }), NOW), "ineligible");
  assert.equal(playerPayoutDecision(player({ ageGroup: "7U" }), NOW), "ineligible");
  assert.equal(playerPayoutDecision(player({ extraPlayer: true }), NOW), "ineligible");
  assert.equal(playerPayoutDecision(player({ agreementSigned: false }), NOW), "pending");
});

test("a coach Need counts only after hand approval and a live or previously live post", () => {
  const base = {
    test: false,
    coachApproved: false,
    liveNow: false,
    closedAfterPosting: false,
    removed: false,
    hidden: false,
    alreadyVerified: false,
  };
  assert.equal(needPayoutDecision({ ...base, liveNow: true }), "pending");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, liveNow: true }), "verified");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, closedAfterPosting: true }), "verified");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true }), "pending");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, liveNow: true, test: true }), "ineligible");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, liveNow: true, removed: true }), "ineligible");
  assert.equal(
    needPayoutDecision({ ...base, coachApproved: true, liveNow: false, removed: true, alreadyVerified: true }),
    "verified",
  );
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, liveNow: true, extraNeed: true }), "ineligible");
  assert.equal(needPayoutDecision({ ...base, coachApproved: true, liveNow: true, agreementSigned: false }), "pending");
});

test("the admin report matches a seeded set and does not cap owed amount", () => {
  const rows: AffiliateLedgerRow[] = [
    row("bucket-mom", "player", "verified", false),
    row("bucket-mom", "player", "verified", true, "2026-11"),
    row("bucket-mom", "player", "pending", false),
    row("bucket-mom", "player", "ineligible", false),
    row("bucket-mom", "need", "verified", false),
    row("travel-dads", "player", "pending", false),
    row("", "player", "verified", false),
  ];
  const extra = Array.from({ length: 100 }, () => row("bucket-mom", "player", "verified", false));
  const players = [...rows, ...extra].filter((item) => item.kind === "player");
  const needs = rows.filter((item) => item.kind === "need");
  const [bucket, travel] = affiliateReport({
    players,
    needs,
    coaches: [{ source: "bucket-mom", campaign: "launch-dec13" }],
  });
  assert.equal(bucket?.source, "bucket-mom");
  assert.deepEqual(bucket?.campaigns, ["launch-dec13"]);
  assert.equal(bucket?.playerSignups, 104);
  assert.equal(bucket?.playerVerified, 102);
  assert.equal(bucket?.playerPending, 1);
  assert.equal(bucket?.coachSignups, 1);
  assert.equal(bucket?.needsLive, 1);
  assert.equal(bucket?.owedCents, 101 * PLAYER_VERIFY_CENTS + NEED_VERIFY_CENTS);
  assert.equal(bucket?.paidCents, PLAYER_VERIFY_CENTS);
  assert.deepEqual(bucket?.payoutMonths, ["2026-11"]);
  assert.equal(travel?.playerSignups, 1);
  assert.equal(travel?.playerPending, 1);
  assert.equal(travel?.owedCents, 0);
  assert.equal(canMarkPayoutMonth("2026-11", NOW), true);
  assert.equal(canMarkPayoutMonth("2026-12", NOW), false);
});

test("creator digest has no personal data and is not sent", () => {
  const body = digestBody("bucket-mom", [
    { source: "bucket-mom", kind: "player_signup", on: "2026-12-15", state: "IN", ageGroup: "12U" },
    { source: "bucket-mom", kind: "player_verified", on: "2026-12-29", state: "OH", ageGroup: "10U" },
    { source: "bucket-mom", kind: "need_live", on: "2026-12-15", state: "IL", ageGroup: "14U" },
    { source: "travel-dads", kind: "player_signup", on: "2026-12-15", state: "IN", ageGroup: "12U" },
  ]);
  assert.match(body, /player signup, 2026-12-15, IN, 12U/);
  assert.match(body, /coach Need live, 2026-12-15, IL, 14U/);
  assert.doesNotMatch(body, /travel-dads/);
  assert.equal(digestHasPersonalData(body), false);
  assert.equal(digestHasPersonalData("parent@example.com"), true);
  assert.equal(digestHasPersonalData("Player #234"), true);
  assert.deepEqual(creatorDigestDelivery(body), { sent: false, reason: "no_creator_addresses_on_file" });
  const source = readFileSync(path.join(process.cwd(), "src/lib/affiliate.ts"), "utf8");
  assert.doesNotMatch(source, /api\.resend\.com|PAYOUT_CAP|test budget|auto-pause|pauseAt/i);
});

function row(
  source: string,
  kind: "player" | "need",
  status: AffiliateLedgerRow["status"],
  paid: boolean,
  payoutMonth: string | null = null,
): AffiliateLedgerRow {
  return {
    source,
    campaign: source ? "launch-dec13" : "",
    kind,
    status,
    amountCents: kind === "player" ? PLAYER_VERIFY_CENTS : NEED_VERIFY_CENTS,
    paid,
    payoutMonth,
    state: "IN",
    ageGroup: "12U",
    createdAt: NOW,
    verifiedAt: status === "verified" ? NOW : null,
  };
}
