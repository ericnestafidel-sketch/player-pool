import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import {
  ALREADY_ON_PLAYER_POOL,
  CREDIT_CAP,
  CREDIT_EARNED_TEXT,
  GIVE_CREDIT_BODY,
  INVITE_CARD_BODY,
  INVITE_CARD_TERMS,
  INVITE_CARD_TITLE,
  NEED_POSTED_INVITE_LINE,
  REFERRAL_HOLD_MS,
  REFERRAL_WINDOW_MS,
  SUBSTITUTE_CREDIT_TEXT,
  appendAudit,
  assignedExpiresAt,
  capFilledAt,
  coachFacingCopyHasEric,
  coachReferralsEnabled,
  creditIsDue,
  creditStatusForCap,
  decideAssign,
  decideHoldResolution,
  decideHoldStart,
  decideLinkAttribution,
  decideManualAttribution,
  decideRedeem,
  decideRevoke,
  foundingSpotsLine,
  foundingSpotsRemaining,
  invitePath,
  inviteShareText,
  paidPlansLaunchedAt,
  paidPlansLive,
  parseInviteCookie,
  parseInviteRef,
  planRewardCredits,
  promoteCreditId,
  randomOpaqueCode,
  referralReviewFlags,
  resolveInviteTouch,
  unassignedExpiresAt,
  welcomeInviteLine,
  type AuditEvent,
  type CreditStatus,
} from "@/lib/referral-rules";

const day = 24 * 60 * 60 * 1000;
const now = new Date("2026-06-15T15:00:00.000Z");
const code = "abcdefghjk";

const flag = process.env.ENABLE_COACH_REFERRALS;
const launch = process.env.PAID_PLANS_LAUNCHED_AT;
const paid = process.env.PAID_CHECKOUT_OPEN;

afterEach(() => {
  if (flag === undefined) delete process.env.ENABLE_COACH_REFERRALS;
  else process.env.ENABLE_COACH_REFERRALS = flag;
  if (launch === undefined) delete process.env.PAID_PLANS_LAUNCHED_AT;
  else process.env.PAID_PLANS_LAUNCHED_AT = launch;
  if (paid === undefined) delete process.env.PAID_CHECKOUT_OPEN;
  else process.env.PAID_CHECKOUT_OPEN = paid;
});

function referrer(status = "approved") {
  return { id: "coach_referrer", email: "sam@club.example", status };
}

test("coach-facing referrals stay off unless the flag is exactly true", () => {
  delete process.env.ENABLE_COACH_REFERRALS;
  assert.equal(coachReferralsEnabled(), false);
  process.env.ENABLE_COACH_REFERRALS = "1";
  assert.equal(coachReferralsEnabled(), false);
  process.env.ENABLE_COACH_REFERRALS = "TRUE";
  assert.equal(coachReferralsEnabled(), false);
  process.env.ENABLE_COACH_REFERRALS = "true";
  assert.equal(coachReferralsEnabled(), true);
});

test("invite codes are opaque, non-sequential, and the link is /join?ref=coach-<code>", () => {
  const codes = new Set<string>();
  for (let i = 0; i < 20; i += 1) {
    const value = randomOpaqueCode();
    assert.match(value, /^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/);
    assert.equal(parseInviteRef(`coach-${value}`), value);
    assert.equal(invitePath(value), `/join?ref=coach-${value}`);
    codes.add(value);
  }
  assert.equal(codes.size, 20);
  assert.equal(parseInviteRef("pg"), null);
  assert.equal(parseInviteRef("coach-1"), null);
  assert.equal(parseInviteRef("coach-OOOOOOOOOO"), null);
  assert.equal(parseInviteRef("Coach-ABCDEFGHJK"), "abcdefghjk");
});

test("first touch keeps the first invite for 30 days and drops it after", () => {
  const landed = new Date(now.getTime() - 10 * day);
  const existing = { code, landedAt: landed };
  const kept = resolveInviteTouch({ existing, incomingCode: "zzzzzzzzzz", now });
  assert.equal(kept.setCookie, false);
  assert.equal(kept.cookie?.code, code);
  const expiredAt = new Date(landed.getTime() + REFERRAL_WINDOW_MS + 1000);
  const replaced = resolveInviteTouch({ existing, incomingCode: "zzzzzzzzzz", now: expiredAt });
  assert.equal(replaced.setCookie, true);
  assert.equal(replaced.cookie?.code, "zzzzzzzzzz");
  const raw = `${code}.${landed.getTime()}`;
  assert.deepEqual(parseInviteCookie(raw, now), existing);
  assert.equal(parseInviteCookie(raw, expiredAt), null);
});

test("link attribution is first-touch, blocks self and already-registered, and ignores a dead referrer", () => {
  const cookie = { code, landedAt: new Date(now.getTime() - day) };
  const base = {
    now,
    cookie,
    referrer: referrer(),
    applicantUserId: "coach_new",
    applicantEmail: "new@family.example",
    existingCoachCreatedAt: null,
    alreadyAttributed: false,
  };
  const ok = decideLinkAttribution(base);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.referrerId, "coach_referrer");

  const self = decideLinkAttribution({ ...base, applicantEmail: "Sam@club.example" });
  assert.equal(self.ok, false);
  if (!self.ok) assert.equal(self.reason, "self");

  const samePerson = decideLinkAttribution({ ...base, applicantUserId: "coach_referrer" });
  assert.equal(samePerson.ok, false);
  if (!samePerson.ok) assert.equal(samePerson.reason, "self");

  const before = decideLinkAttribution({
    ...base,
    existingCoachCreatedAt: new Date(cookie.landedAt.getTime() - day),
  });
  assert.equal(before.ok, false);
  if (!before.ok) assert.equal(before.reason, "already_registered");

  const laterRequest = decideLinkAttribution({
    ...base,
    existingCoachCreatedAt: new Date(cookie.landedAt.getTime() + 1000),
  });
  assert.equal(laterRequest.ok, false);
  if (!laterRequest.ok) assert.equal(laterRequest.reason, "request_exists");

  const inactive = decideLinkAttribution({ ...base, referrer: referrer("suspended") });
  assert.equal(inactive.ok, false);
  if (!inactive.ok) assert.equal(inactive.reason, "referrer_inactive");

  const locked = decideLinkAttribution({ ...base, alreadyAttributed: true });
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.equal(locked.reason, "already_attributed");

  const stale = decideLinkAttribution({
    ...base,
    cookie: { code, landedAt: new Date(now.getTime() - REFERRAL_WINDOW_MS - 1) },
  });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.reason, "expired");

  assert.equal(ALREADY_ON_PLAYER_POOL, "You're already on Player Pool — sign in.");
});

test("manual match is an admin action, refuses self-referral, and never overwrites", () => {
  const reason = "Referrer emailed us the coach's name and team.";
  const ok = decideManualAttribution({
    alreadyAttributed: false,
    referrer: referrer(),
    applicantUserId: "coach_new",
    applicantEmail: "new@family.example",
    reason,
  });
  assert.equal(ok.ok, true);
  const overwrite = decideManualAttribution({
    alreadyAttributed: true,
    referrer: referrer(),
    applicantUserId: "coach_new",
    applicantEmail: "new@family.example",
    reason,
  });
  assert.equal(overwrite.ok, false);
  if (!overwrite.ok) assert.equal(overwrite.reason, "already_attributed");
  const self = decideManualAttribution({
    alreadyAttributed: false,
    referrer: referrer(),
    applicantUserId: "coach_other",
    applicantEmail: "sam@club.example",
    reason,
  });
  assert.equal(self.ok, false);
  if (!self.ok) assert.equal(self.reason, "self");
  const short = decideManualAttribution({
    alreadyAttributed: false,
    referrer: referrer(),
    applicantUserId: "coach_new",
    applicantEmail: "new@family.example",
    reason: "no",
  });
  assert.equal(short.ok, false);
});

test("the reward hold waits 7 days, clears on the first application, and voids a Need deleted inside the hold", () => {
  const postedAt = new Date(now.getTime() - 2 * day);
  assert.deepEqual(
    decideHoldStart({ attributed: true, approved: true, clearedAlready: false, holding: false }),
    { action: "start" },
  );
  assert.equal(
    decideHoldStart({ attributed: true, approved: false, clearedAlready: false, holding: false }).action,
    "skip",
  );
  assert.equal(
    decideHoldStart({ attributed: true, approved: true, clearedAlready: true, holding: false }).action,
    "skip",
  );
  const waiting = decideHoldResolution({
    status: "holding",
    postedAt,
    endedAt: null,
    now,
    applicationAt: null,
  });
  assert.equal(waiting.action, "wait");
  const applied = decideHoldResolution({
    status: "holding",
    postedAt,
    endedAt: null,
    now,
    applicationAt: new Date(postedAt.getTime() + day),
  });
  assert.deepEqual(applied, { action: "clear", reason: "first_application" });
  const deleted = decideHoldResolution({
    status: "holding",
    postedAt,
    endedAt: new Date(postedAt.getTime() + 3 * day),
    now,
    applicationAt: null,
  });
  assert.equal(deleted.action, "void");
  const afterVoid = decideHoldStart({ attributed: true, approved: true, clearedAlready: false, holding: false });
  assert.equal(afterVoid.action, "start");
  const survived = decideHoldResolution({
    status: "holding",
    postedAt: new Date(now.getTime() - REFERRAL_HOLD_MS - 1000),
    endedAt: null,
    now,
    applicationAt: null,
  });
  assert.deepEqual(survived, { action: "clear", reason: "seven_days" });
  const closedAfterHold = decideHoldResolution({
    status: "holding",
    postedAt: new Date(now.getTime() - 8 * day),
    endedAt: new Date(now.getTime() - day),
    now,
    applicationAt: null,
  });
  assert.deepEqual(closedAfterHold, { action: "clear", reason: "seven_days" });
  const appliedAfterClose = decideHoldResolution({
    status: "holding",
    postedAt,
    endedAt: new Date(postedAt.getTime() + day),
    now,
    applicationAt: new Date(postedAt.getTime() + 2 * day),
  });
  assert.equal(appliedAfterClose.action, "void");
});

test("Founding Coach copy switches at 30 and the substitute credit replaces the badge only when the cap is full", () => {
  assert.equal(foundingSpotsRemaining(0), 30);
  assert.equal(foundingSpotsRemaining(29), 1);
  assert.equal(foundingSpotsRemaining(30), 0);
  assert.match(foundingSpotsLine(1) ?? "", /1 of 30 spots left/);
  assert.equal(foundingSpotsLine(0), null);
  const open = planRewardCredits({
    referrerActive: true,
    referredFounding: true,
    referrerBankedCount: 0,
    referredBankedCount: 0,
    launchAt: null,
  });
  assert.deepEqual(open.map((credit) => credit.kind), ["referrer"]);
  const full = planRewardCredits({
    referrerActive: true,
    referredFounding: false,
    referrerBankedCount: 0,
    referredBankedCount: 0,
    launchAt: null,
  });
  assert.deepEqual(full.map((credit) => credit.kind), ["referrer", "referred"]);
  const removed = planRewardCredits({
    referrerActive: false,
    referredFounding: false,
    referrerBankedCount: 0,
    referredBankedCount: 0,
    launchAt: null,
  });
  assert.deepEqual(removed.map((credit) => credit.kind), ["referred"]);
  const dates = Array.from({ length: FOUNDING_COACH_LIMIT }, (_, index) => new Date(Date.UTC(2026, 0, index + 1)));
  assert.equal(capFilledAt(dates.slice(0, 29)), null);
  assert.equal(capFilledAt(dates)?.toISOString(), dates[29]?.toISOString());
});

test("a coach banks at most 10 credits and the next one waits until a slot opens", () => {
  const statuses: CreditStatus[] = [];
  let banked = 0;
  for (let i = 0; i < 12; i += 1) {
    const status = creditStatusForCap(banked);
    statuses.push(status);
    if (status === "banked") banked += 1;
  }
  assert.equal(statuses.filter((status) => status === "banked").length, CREDIT_CAP);
  assert.equal(statuses.filter((status) => status === "pending_cap").length, 2);
  const waiting = promoteCreditId([
    { id: "b", status: "pending_cap", createdAtMs: 2 },
    { id: "a", status: "pending_cap", createdAtMs: 1 },
    { id: "c", status: "banked", createdAtMs: 0 },
  ]);
  assert.equal(waiting, "a");
});

test("giving a credit is irreversible, gift-link only, and credits do not expire while the program runs", () => {
  const email = decideAssign({ status: "banked", via: "email", email: "Parent@Family.Example", now });
  assert.equal(email.ok, false);
  if (!email.ok) assert.equal(email.reason, "email");
  const gift = decideAssign({ status: "banked", via: "gift_link", email: null, now });
  assert.equal(gift.ok, true);
  if (gift.ok) {
    assert.equal(gift.email, null);
    assert.equal(gift.expiresAt, null);
  }
  const again = decideAssign({ status: "assigned", via: "gift_link", email: null, now });
  assert.equal(again.ok, false);
  const pending = decideAssign({ status: "pending_cap", via: "gift_link", email: null, now });
  assert.equal(pending.ok, false);
  delete process.env.PAID_PLANS_LAUNCHED_AT;
  delete process.env.PAID_CHECKOUT_OPEN;
  assert.equal(paidPlansLive(now), false);
  const early = decideRedeem({
    status: "assigned",
    expiresAt: null,
    now,
    plan: "season",
    paidPlansLive: false,
    matched: true,
  });
  assert.equal(early.ok, false);
  if (!early.ok) assert.equal(early.reason, "not_live");
  const yearly = decideRedeem({
    status: "assigned",
    expiresAt: null,
    now,
    plan: "yearly",
    paidPlansLive: true,
    matched: true,
  });
  assert.equal(yearly.ok, false);
  const season = decideRedeem({
    status: "assigned",
    expiresAt: assignedExpiresAt(now),
    now,
    plan: "season",
    paidPlansLive: true,
    matched: true,
  });
  assert.equal(season.ok, true);
  const pastExpiry = decideRedeem({
    status: "assigned",
    expiresAt: new Date("2020-01-01T00:00:00.000Z"),
    now,
    plan: "season",
    paidPlansLive: true,
    matched: true,
  });
  assert.equal(pastExpiry.ok, true);
  assert.equal(unassignedExpiresAt(null), null);
  const opened = new Date("2027-01-01T00:00:00.000Z");
  assert.equal(unassignedExpiresAt(opened), null);
  assert.equal(assignedExpiresAt(opened), null);
  assert.equal(creditIsDue({ status: "banked", expiresAt: null, now: opened }), false);
  assert.equal(creditIsDue({ status: "assigned", expiresAt: null, now }), false);
  assert.equal(paidPlansLaunchedAt("not-a-date"), null);
});

test("revocation removes unassigned credits when a coach is removed and leaves a family's credit alone", () => {
  assert.equal(decideRevoke({ status: "banked", cause: "coach_removed", reason: "" }).ok, true);
  assert.equal(decideRevoke({ status: "pending_cap", cause: "coach_removed", reason: "" }).ok, true);
  const assigned = decideRevoke({ status: "assigned", cause: "coach_removed", reason: "" });
  assert.equal(assigned.ok, false);
  if (!assigned.ok) assert.equal(assigned.reason, "assigned");
  assert.equal(decideRevoke({ status: "assigned", cause: "admin", reason: "Fake coach" }).ok, true);
  assert.equal(decideRevoke({ status: "redeemed", cause: "admin", reason: "Fake coach" }).ok, false);
  assert.equal(decideRevoke({ status: "banked", cause: "admin", reason: "no" }).ok, false);
});

test("same-org referrals are flagged, same-person emails are blocked signals, and public inboxes are a weak signal", () => {
  const org = referralReviewFlags({
    referrerEmail: "sam@storm.example",
    referredEmail: "pat@storm.example",
    referrerOrg: "Indy Storm",
    referredOrg: "indy storm",
    referrerName: "Sam Rivera",
    referredName: "Pat Lee",
  });
  assert.equal(org.sameCustomDomain, true);
  assert.equal(org.sameOrg, true);
  assert.equal(org.similarName, false);
  assert.equal(org.sameEmail, false);
  const person = referralReviewFlags({
    referrerEmail: "sam@gmail.com",
    referredEmail: "sam.rivera@gmail.com",
    referrerOrg: "Not given",
    referredOrg: "Not given",
    referrerName: "Sam Rivera",
    referredName: "Samuel Rivera",
  });
  assert.equal(person.samePublicDomain, true);
  assert.equal(person.sameCustomDomain, false);
  assert.equal(person.sameOrg, false);
  assert.equal(person.similarName, true);
  const same = referralReviewFlags({
    referrerEmail: "sam@club.example",
    referredEmail: "sam@club.example",
    referrerOrg: "Club",
    referredOrg: "Club",
    referrerName: "Sam Rivera",
    referredName: "Sam Rivera",
  });
  assert.equal(same.sameEmail, true);
});

test("the audit log only grows, and coach-facing copy does not name Eric or promise cash", () => {
  const first: AuditEvent = {
    id: "1",
    type: "link_issued",
    at: now.toISOString(),
    actorType: "system",
    actorId: null,
    referrerCoachId: null,
    referredCoachId: "coach_referrer",
    creditId: null,
    needId: null,
    detail: {},
  };
  const log = appendAudit([], first);
  const next = appendAudit(log, { ...first, id: "2", type: "attribution_set" });
  assert.equal(log.length, 1);
  assert.equal(log[0], first);
  assert.equal(next.length, 2);
  assert.equal(next[0]?.type, "link_issued");
  const share = inviteShareText("https://player-pool.net/join?ref=coach-abcdefghjk");
  const pieces = [
    INVITE_CARD_TITLE,
    INVITE_CARD_BODY,
    INVITE_CARD_TERMS,
    foundingSpotsLine(4) ?? "",
    share,
    CREDIT_EARNED_TEXT,
    GIVE_CREDIT_BODY,
    SUBSTITUTE_CREDIT_TEXT,
    NEED_POSTED_INVITE_LINE,
    welcomeInviteLine("https://player-pool.net/join?ref=coach-abcdefghjk"),
  ];
  for (const piece of pieces) assert.equal(coachFacingCopyHasEric(piece), false);
  assert.match(INVITE_CARD_TERMS, /No cash value/);
  assert.match(share, /no names or phone numbers shared/);
  assert.match(CREDIT_EARNED_TEXT, /No cash value/);
  assert.doesNotMatch(pieces.join("\n"), /\bEric\b/);
});
