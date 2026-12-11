import { FOUNDING_COACH_LIMIT } from "@/lib/founding";

/** Opaque invite alphabet: 32 characters, so a random byte maps evenly. Excludes 0/o, 1/i/l. */
export const INVITE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export const COACH_INVITE_COOKIE = "pp_coach_invite";
export const REFERRAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const REFERRAL_HOLD_MS = 7 * 24 * 60 * 60 * 1000;
export const CREDIT_CAP = 10;
export const CREDIT_EXPIRY_MONTHS = 12;
export const GIFT_CODE_LENGTH = 12;

export const ALREADY_ON_PLAYER_POOL = "You're already on Player Pool — sign in.";

export const INVITE_CARD_TITLE = "Invite a coach";
export const INVITE_CARD_BODY =
  "Know a coach who's always one player short? Send them your invite link. When they're approved and post their first open spot, you earn a free parent-season credit to give to a family on your team.";
export const INVITE_CARD_TERMS =
  "Credits bank until paid listings launch — coaches are always free, so the credit is yours to give away. No cash value.";
export const NEED_POSTED_INVITE_LINE = "Know a coach who needs a player? Send them your invite link.";
export const CREDIT_EARNED_TEXT =
  "You earned a free parent-season credit. A coach you invited posted their first open spot. The credit is banked in your account — give it to a family anytime from your dashboard. It becomes redeemable when paid listings launch. No cash value.";
export const SUBSTITUTE_CREDIT_TEXT =
  "You earned a free parent-season credit for posting your first open spot. Give it to a family on your team from your dashboard. It becomes redeemable when paid listings launch. No cash value.";
export const GIVE_CREDIT_TITLE = "Give this credit to a family";
export const GIVE_CREDIT_BODY =
  "One free season listing for one player, redeemable when paid listings launch. Enter the parent's email, or copy a gift link to text them. Once you give it, it's theirs — you can't take it back.";

/** FTC material-connection disclosure. Always part of the pre-written share text. */
export const SHARE_DISCLOSURE =
  "Heads up: if you join and post your first open spot, I earn a free parent-season credit to give to a family.";
export const SHARE_DISCLOSURE_NOTE =
  "The message includes a line saying you earn a credit. Keep that line if you change the message.";
export const GIVE_CREDIT_NOTE =
  "Only enter the email of a parent on your team who would welcome it, and check it first. Once it's sent, the credit can't be moved. Not sure of the address? Copy a gift link instead.";

export function giftCreditEmailText(): string {
  return [
    "A coach gave your family a free season listing on Player Pool.",
    "",
    "One player, one season, redeemable when paid listings launch. No cash value, and it cannot be sold or exchanged for cash.",
    "",
    "Create a parent account with this email address, then list your player. The credit stays on this email until paid listings launch. If you list during the free launch, the credit waits for the first paid season.",
    "",
    "If you weren't expecting this, you can ignore it. We won't email you about it again.",
    "",
    "The Player Pool team",
  ].join("\n");
}

export const SHARE_MEASUREMENT_NOTE =
  "Copy clicks are a proxy for shares. The coach sends the invite from their own phone, so actual sends are not counted.";

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "mail.com",
  "comcast.net",
  "sbcglobal.net",
  "att.net",
  "verizon.net",
  "ymail.com",
]);

const EMPTY_ORGS = new Set(["", "not given", "n a", "na", "none", "n/a"]);

export type ReferralSource = "link" | "manual";
export type CreditKind = "referrer" | "referred";
export type CreditStatus = "banked" | "pending_cap" | "assigned" | "redeemed" | "expired" | "revoked";
export type HoldClearReason = "seven_days" | "first_application";

export type InviteTouch = { code: string; landedAt: Date };

export type AuditEvent = {
  id: string;
  type: string;
  at: string;
  actorType: "system" | "coach" | "admin";
  actorId: string | null;
  referrerCoachId: string | null;
  referredCoachId: string | null;
  creditId: string | null;
  needId: string | null;
  detail: Record<string, string | number | boolean | null>;
};

/** Coach-facing referral copy stays off until this is the string "true". */
export function coachReferralsEnabled(): boolean {
  return process.env["ENABLE_COACH_REFERRALS"] === "true";
}

/** ISO timestamp of paid-plan launch. Unset means credits are not redeemable and unassigned credits do not expire. */
export function paidPlansLaunchedAt(env: string | undefined = process.env["PAID_PLANS_LAUNCHED_AT"]): Date | null {
  const raw = env?.trim();
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function paidPlansLive(now = new Date()): boolean {
  const launch = paidPlansLaunchedAt();
  if (launch && launch.getTime() <= now.getTime()) return true;
  const flag = process.env["PAID_CHECKOUT_OPEN"]?.trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getTime());
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

export function unassignedExpiresAt(launch: Date | null): Date | null {
  if (!launch) return null;
  return addMonths(launch, CREDIT_EXPIRY_MONTHS);
}

export function assignedExpiresAt(assignedAt: Date): Date {
  return addMonths(assignedAt, CREDIT_EXPIRY_MONTHS);
}

const CODE_RE = new RegExp(`^[${INVITE_ALPHABET}]{10}$`);

export function randomOpaqueCode(length = 10): string {
  const chars: string[] = [];
  const alphabet = INVITE_ALPHABET;
  const limit = 256 - (256 % alphabet.length);
  while (chars.length < length) {
    const buf = new Uint8Array(length);
    crypto.getRandomValues(buf);
    for (const value of buf) {
      if (value >= limit) continue;
      chars.push(alphabet[value % alphabet.length] ?? alphabet[0]);
      if (chars.length === length) break;
    }
  }
  return chars.join("");
}

/** `coach-<code>` from the invite link. Anything else is not an invite ref. */
export function parseInviteRef(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed.startsWith("coach-")) return null;
  const code = trimmed.slice("coach-".length);
  return CODE_RE.test(code) ? code : null;
}

export function inviteRefParam(code: string): string {
  return `coach-${code}`;
}

export function invitePath(code: string): string {
  return `/join?ref=${inviteRefParam(code)}`;
}

export function giftPath(code: string): string {
  return `/gift/${code}`;
}

export function serializeInviteCookie(touch: InviteTouch): string {
  return `${touch.code}.${touch.landedAt.getTime()}`;
}

/** A cookie outside the 30-day window, or with a bad code, is treated as absent. */
export function parseInviteCookie(value: string | null | undefined, now: Date): InviteTouch | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const code = value.slice(0, dot);
  const ms = Number(value.slice(dot + 1));
  if (!CODE_RE.test(code) || !Number.isInteger(ms)) return null;
  if (ms > now.getTime() + 60_000) return null;
  if (now.getTime() - ms > REFERRAL_WINDOW_MS) return null;
  return { code, landedAt: new Date(ms) };
}

/**
 * First stored ref wins for 30 days. A second link does not replace it.
 * An expired cookie is replaced by a new landing.
 */
export function resolveInviteTouch(input: {
  existing: InviteTouch | null;
  incomingCode: string | null;
  now: Date;
}): { cookie: InviteTouch | null; setCookie: boolean } {
  if (input.existing) {
    const age = input.now.getTime() - input.existing.landedAt.getTime();
    if (age >= 0 && age <= REFERRAL_WINDOW_MS) {
      return { cookie: input.existing, setCookie: false };
    }
  }
  if (input.incomingCode && CODE_RE.test(input.incomingCode)) {
    return { cookie: { code: input.incomingCode, landedAt: input.now }, setCookie: true };
  }
  return { cookie: null, setCookie: false };
}

export function emailsEqual(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 200) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export type LinkDenyReason =
  | "missing"
  | "expired"
  | "unknown_code"
  | "referrer_inactive"
  | "self"
  | "already_registered"
  | "request_exists"
  | "already_attributed"
  | "before_landing";

export function decideLinkAttribution(input: {
  now: Date;
  cookie: InviteTouch | null;
  referrer: { id: string; email: string; status: string } | null;
  applicantUserId: string;
  applicantEmail: string;
  /** Set when this email or account already has a coach row. */
  existingCoachCreatedAt: Date | null;
  alreadyAttributed: boolean;
}): { ok: true; referrerId: string; landedAt: Date; source: "link" } | { ok: false; reason: LinkDenyReason } {
  if (!input.cookie) return { ok: false, reason: "missing" };
  const age = input.now.getTime() - input.cookie.landedAt.getTime();
  if (age < 0) return { ok: false, reason: "before_landing" };
  if (age > REFERRAL_WINDOW_MS) return { ok: false, reason: "expired" };
  if (input.alreadyAttributed) return { ok: false, reason: "already_attributed" };
  if (!input.referrer) return { ok: false, reason: "unknown_code" };
  if (input.referrer.status !== "approved") return { ok: false, reason: "referrer_inactive" };
  if (emailsEqual(input.referrer.email, input.applicantEmail) || input.referrer.id === input.applicantUserId) {
    return { ok: false, reason: "self" };
  }
  if (input.existingCoachCreatedAt) {
    if (input.existingCoachCreatedAt.getTime() < input.cookie.landedAt.getTime()) {
      return { ok: false, reason: "already_registered" };
    }
    return { ok: false, reason: "request_exists" };
  }
  if (input.now.getTime() < input.cookie.landedAt.getTime()) return { ok: false, reason: "before_landing" };
  return { ok: true, referrerId: input.referrer.id, landedAt: input.cookie.landedAt, source: "link" };
}

export function decideManualAttribution(input: {
  alreadyAttributed: boolean;
  referrer: { id: string; email: string; status: string } | null;
  applicantUserId: string;
  applicantEmail: string;
  reason: string;
}): { ok: true; referrerId: string } | { ok: false; reason: "already_attributed" | "unknown_referrer" | "referrer_inactive" | "self" | "reason" } {
  if (input.reason.trim().length < 4) return { ok: false, reason: "reason" };
  if (input.alreadyAttributed) return { ok: false, reason: "already_attributed" };
  if (!input.referrer) return { ok: false, reason: "unknown_referrer" };
  if (input.referrer.status !== "approved") return { ok: false, reason: "referrer_inactive" };
  if (emailsEqual(input.referrer.email, input.applicantEmail) || input.referrer.id === input.applicantUserId) {
    return { ok: false, reason: "self" };
  }
  return { ok: true, referrerId: input.referrer.id };
}

export function decideHoldStart(input: {
  attributed: boolean;
  approved: boolean;
  clearedAlready: boolean;
  holding: boolean;
}): { action: "start" } | { action: "skip"; reason: "no_attribution" | "not_approved" | "already_triggered" | "hold_open" } {
  if (!input.attributed) return { action: "skip", reason: "no_attribution" };
  if (!input.approved) return { action: "skip", reason: "not_approved" };
  if (input.clearedAlready) return { action: "skip", reason: "already_triggered" };
  if (input.holding) return { action: "skip", reason: "hold_open" };
  return { action: "start" };
}

/**
 * Clear on the first parent application while the Need is still up, or once it has been
 * live for 7 days. A Need closed or removed before both of those voids the hold.
 * Closing after day 7 still clears: the Need survived the hold.
 */
export function decideHoldResolution(input: {
  status: "holding" | "cleared" | "void";
  postedAt: Date;
  endedAt: Date | null;
  now: Date;
  applicationAt: Date | null;
}): { action: "clear"; reason: HoldClearReason } | { action: "void" } | { action: "wait" } {
  if (input.status !== "holding") return { action: "wait" };
  const applicationCounts =
    input.applicationAt != null &&
    input.applicationAt.getTime() >= input.postedAt.getTime() &&
    (input.endedAt == null || input.applicationAt.getTime() <= input.endedAt.getTime());
  if (applicationCounts) return { action: "clear", reason: "first_application" };
  if (input.endedAt) {
    const lived = input.endedAt.getTime() - input.postedAt.getTime();
    if (lived >= REFERRAL_HOLD_MS) return { action: "clear", reason: "seven_days" };
    return { action: "void" };
  }
  if (input.now.getTime() - input.postedAt.getTime() >= REFERRAL_HOLD_MS) {
    return { action: "clear", reason: "seven_days" };
  }
  return { action: "wait" };
}

export function creditStatusForCap(bankedCount: number): "banked" | "pending_cap" {
  return bankedCount >= CREDIT_CAP ? "pending_cap" : "banked";
}

export type PlannedCredit = {
  kind: CreditKind;
  owner: "referrer" | "referred";
  status: "banked" | "pending_cap";
  expiresAt: Date | null;
};

/** Referrer credit is independent of the Founding Coach cap. Substitute only when the referred coach did not receive Founding Coach status. */
export function planRewardCredits(input: {
  referrerActive: boolean;
  referredFounding: boolean;
  referrerBankedCount: number;
  referredBankedCount: number;
  launchAt: Date | null;
}): PlannedCredit[] {
  const expiresAt = unassignedExpiresAt(input.launchAt);
  const planned: PlannedCredit[] = [];
  if (input.referrerActive) {
    planned.push({
      kind: "referrer",
      owner: "referrer",
      status: creditStatusForCap(input.referrerBankedCount),
      expiresAt,
    });
  }
  if (!input.referredFounding) {
    planned.push({
      kind: "referred",
      owner: "referred",
      status: creditStatusForCap(input.referredBankedCount),
      expiresAt,
    });
  }
  return planned;
}

export function receivedFoundingStatus(foundingCoach: boolean, foundingNumber: number | null): boolean {
  return foundingCoach || foundingNumber != null;
}

export function decideAssign(input: {
  status: CreditStatus;
  via: "email" | "gift_link";
  email: string | null;
  now: Date;
}):
  | { ok: true; email: string | null; expiresAt: Date }
  | { ok: false; reason: "not_banked" | "email" | "terminal" } {
  if (input.status === "assigned" || input.status === "redeemed" || input.status === "expired" || input.status === "revoked") {
    return { ok: false, reason: "terminal" };
  }
  if (input.status !== "banked") return { ok: false, reason: "not_banked" };
  if (input.via === "email") {
    if (!input.email || !normalizeEmail(input.email)) return { ok: false, reason: "email" };
    return { ok: true, email: normalizeEmail(input.email), expiresAt: assignedExpiresAt(input.now) };
  }
  return { ok: true, email: null, expiresAt: assignedExpiresAt(input.now) };
}

export function decideRedeem(input: {
  status: CreditStatus;
  expiresAt: Date | null;
  now: Date;
  plan: "season" | "yearly";
  paidPlansLive: boolean;
  matched: boolean;
}): { ok: true } | { ok: false; reason: "not_live" | "plan" | "status" | "expired" | "match" } {
  if (!input.paidPlansLive) return { ok: false, reason: "not_live" };
  if (input.plan !== "season") return { ok: false, reason: "plan" };
  if (input.status !== "assigned") return { ok: false, reason: "status" };
  if (input.expiresAt && input.expiresAt.getTime() <= input.now.getTime()) return { ok: false, reason: "expired" };
  if (!input.matched) return { ok: false, reason: "match" };
  return { ok: true };
}

export function creditIsDue(input: { status: CreditStatus; expiresAt: Date | null; now: Date }): boolean {
  if (input.status !== "banked" && input.status !== "pending_cap" && input.status !== "assigned") return false;
  if (!input.expiresAt) return false;
  return input.expiresAt.getTime() <= input.now.getTime();
}

export function decideRevoke(input: {
  status: CreditStatus;
  cause: "admin" | "coach_removed";
  reason: string;
}): { ok: true } | { ok: false; reason: "terminal" | "assigned" | "reason" } {
  if (input.status === "redeemed" || input.status === "expired" || input.status === "revoked") {
    return { ok: false, reason: "terminal" };
  }
  if (input.cause === "coach_removed") {
    if (input.status === "assigned") return { ok: false, reason: "assigned" };
    if (input.status !== "banked" && input.status !== "pending_cap") return { ok: false, reason: "terminal" };
    return { ok: true };
  }
  if (input.reason.trim().length < 4) return { ok: false, reason: "reason" };
  if (input.status !== "banked" && input.status !== "pending_cap" && input.status !== "assigned") {
    return { ok: false, reason: "terminal" };
  }
  return { ok: true };
}

export function promoteCreditId(rows: { id: string; status: CreditStatus; createdAtMs: number }[]): string | null {
  const pending = rows
    .filter((row) => row.status === "pending_cap")
    .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
  return pending[0]?.id ?? null;
}

export function foundingSpotsRemaining(foundingCount: number): number {
  const count = Number.isFinite(foundingCount) ? Math.max(0, Math.floor(foundingCount)) : 0;
  return Math.max(0, FOUNDING_COACH_LIMIT - count);
}

export function foundingSpotsLine(remaining: number): string | null {
  if (remaining <= 0) return null;
  return `Coaches you invite can still earn Founding Coach status — ${remaining} of ${FOUNDING_COACH_LIMIT} spots left.`;
}

export function invitedJoinedLine(count: number): string | null {
  if (count <= 0) return null;
  if (count === 1) return "1 coach you invited has joined.";
  return `${count} coaches you invited have joined.`;
}

export function inviteShareText(link: string): string {
  return `Hey — I've been using Player Pool to find subs. It's free for coaches: you post the open spot (age, positions, county) and parents apply in the app, no names or phone numbers shared. ${SHARE_DISCLOSURE} Here's my invite link if you want in: ${link}`;
}

export function welcomeInviteLine(link: string): string {
  return `Know a coach who needs a player? Send them your invite link: ${link}`;
}

export function capFilledAt(approvedAts: Date[]): Date | null {
  if (approvedAts.length < FOUNDING_COACH_LIMIT) return null;
  const sorted = [...approvedAts].sort((a, b) => a.getTime() - b.getTime());
  return sorted[FOUNDING_COACH_LIMIT - 1] ?? null;
}

export function appendAudit<T extends { id: string }>(events: readonly T[], event: T): T[] {
  return [...events, event];
}

export type ReviewFlags = {
  sameEmail: boolean;
  sameCustomDomain: boolean;
  samePublicDomain: boolean;
  domain: string | null;
  sameOrg: boolean;
  similarName: boolean;
};

export function referralReviewFlags(input: {
  referrerEmail: string;
  referredEmail: string;
  referrerOrg: string;
  referredOrg: string;
  referrerName: string;
  referredName: string;
}): ReviewFlags {
  const referrerEmail = input.referrerEmail.trim().toLowerCase();
  const referredEmail = input.referredEmail.trim().toLowerCase();
  const sameEmail = referrerEmail.length > 0 && referrerEmail === referredEmail;
  const referrerDomain = referrerEmail.split("@")[1] ?? "";
  const referredDomain = referredEmail.split("@")[1] ?? "";
  const sameDomain = referrerDomain.length > 0 && referrerDomain === referredDomain && !sameEmail;
  const publicDomain = PUBLIC_EMAIL_DOMAINS.has(referrerDomain);
  const referrerOrg = normalizeOrg(input.referrerOrg);
  const referredOrg = normalizeOrg(input.referredOrg);
  return {
    sameEmail,
    sameCustomDomain: sameDomain && !publicDomain,
    samePublicDomain: sameDomain && publicDomain,
    domain: sameDomain ? referrerDomain : null,
    sameOrg: referrerOrg.length > 0 && referrerOrg === referredOrg && !EMPTY_ORGS.has(referrerOrg),
    similarName: similarPersonName(input.referrerName, input.referredName),
  };
}

export function reviewFlagLabels(flags: ReviewFlags): string[] {
  const labels: string[] = [];
  if (flags.sameEmail) labels.push("Same email as the referring coach — blocked, not a referral.");
  if (flags.sameCustomDomain && flags.domain) {
    labels.push(`Same email domain (${flags.domain}). Same-org referrals are allowed; confirm this is not the same person.`);
  }
  if (flags.samePublicDomain && flags.domain) {
    labels.push(`Both use ${flags.domain}. That alone is a weak signal.`);
  }
  if (flags.sameOrg) labels.push("Same organization. Allowed — still worth a look.");
  if (flags.similarName) labels.push("Near-identical name. Confirm this is not the same person.");
  return labels;
}

function normalizeOrg(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function levenshtein(left: string, right: string): number {
  const rows = left.length + 1;
  const cols = right.length + 1;
  const grid: number[] = new Array(rows * cols).fill(0);
  for (let row = 0; row < rows; row += 1) grid[row * cols] = row;
  for (let col = 0; col < cols; col += 1) grid[col] = col;
  for (let row = 1; row < rows; row += 1) {
    for (let col = 1; col < cols; col += 1) {
      const cost = left[row - 1] === right[col - 1] ? 0 : 1;
      grid[row * cols + col] = Math.min(
        grid[(row - 1) * cols + col] + 1,
        grid[row * cols + (col - 1)] + 1,
        grid[(row - 1) * cols + (col - 1)] + cost,
      );
    }
  }
  return grid[rows * cols - 1] ?? 0;
}

function similarToken(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  if (shorter.length >= 3 && longer.startsWith(shorter)) return true;
  return levenshtein(left, right) <= 2 && Math.abs(left.length - right.length) <= 3;
}

export function similarPersonName(left: string, right: string): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (levenshtein(a, b) <= 2 && Math.max(a.length, b.length) >= 6) return true;
  const aParts = a.split(" ");
  const bParts = b.split(" ");
  if (aParts.length < 2 || bParts.length < 2) return false;
  const aFirst = aParts[0] ?? "";
  const bFirst = bParts[0] ?? "";
  const aLast = aParts[aParts.length - 1] ?? "";
  const bLast = bParts[bParts.length - 1] ?? "";
  return similarToken(aFirst, bFirst) && similarToken(aLast, bLast);
}

export function coachFacingCopyHasEric(text: string): boolean {
  return /\beric\b/i.test(text);
}
