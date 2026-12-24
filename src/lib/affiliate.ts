/**
 * Creator affiliate attribution. First touch wins for 90 days.
 * Pay once per new account: $5 after a parent's first eligible listing has been live 14 days,
 * $10 on a coach's first qualifying Need. Extra players, Needs, and reposts earn nothing.
 * No cap and no spend limit. The app never stops payouts on its own. Creator notices carry no personal data.
 * No creator email addresses are on file, so the digest is built and not sent.
 */

export const AFFILIATE_COOKIE = "pp_aff";
/** 90 days. */
export const AFFILIATE_COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

export const PLAYER_VERIFY_CENTS = 500;
export const NEED_VERIFY_CENTS = 1000;
export const PLAYER_LIVE_MS = 14 * 24 * 60 * 60 * 1000;

/** Payout states are the launch states named in the affiliate rules, not a future expansion. */
export const AFFILIATE_STATES = ["IN", "IL", "OH"] as const;
export const AFFILIATE_AGE_GROUPS = [
  "8U",
  "9U",
  "10U",
  "11U",
  "12U",
  "13U",
  "14U",
  "15U",
  "16U",
  "17U",
] as const;

export const CANONICAL_AFFILIATE_LINKS = {
  bucketMom: "https://player-pool.net/?utm_source=bucket-mom&utm_medium=affiliate&utm_campaign=launch-dec13",
  travelDads: "https://player-pool.net/?utm_source=travel-dads&utm_medium=affiliate&utm_campaign=launch-dec13",
} as const;

export type AffiliateTouch = {
  source: string;
  medium: "affiliate";
  campaign: string;
  landedAt: string;
};

export type PayoutStatus = "pending" | "verified" | "ineligible";

export type PlayerPayoutInput = {
  state: string;
  ageGroup: string;
  /** Admin TEST profile, or a coach/parent label that starts with TEST. */
  test: boolean;
  /** An earlier live listing for the same parent, birth year, age group, state, and county. */
  duplicate: boolean;
  /** This parent account already earned the one-time $5. Extra players earn nothing. */
  extraPlayer?: boolean;
  /** A separately signed agreement is required before a paid link counts. */
  agreementSigned?: boolean;
  createdAt: Date;
  deletedAt: Date | null;
  alreadyVerified: boolean;
};

export type NeedPayoutInput = {
  test: boolean;
  /** Hand-approved. A pending or denied coach does not count. */
  coachApproved: boolean;
  /** On the board now: not closed, hidden, or removed, and not past its close date. */
  liveNow: boolean;
  /** The coach closed it after it had been posted. That means it was live. */
  closedAfterPosting: boolean;
  removed: boolean;
  hidden: boolean;
  alreadyVerified: boolean;
  /** This coach account already earned the one-time $10. Extra Needs and reposts earn nothing. */
  extraNeed?: boolean;
  agreementSigned?: boolean;
};

export type AffiliateLedgerRow = {
  source: string;
  campaign: string;
  kind: "player" | "need";
  status: PayoutStatus;
  amountCents: number;
  paid: boolean;
  payoutMonth: string | null;
  state: string;
  ageGroup: string;
  createdAt: Date;
  verifiedAt: Date | null;
};

export type AffiliateCoachTouch = {
  source: string;
  campaign: string;
};

export type AffiliateSourceReport = {
  source: string;
  campaigns: string[];
  playerSignups: number;
  playerVerified: number;
  playerPending: number;
  coachSignups: number;
  needsLive: number;
  needsPending: number;
  owedCents: number;
  paidCents: number;
  payoutMonths: string[];
};

export type DigestKind = "player_signup" | "player_verified" | "need_live";

export type DigestItem = {
  source: string;
  kind: DigestKind;
  /** Calendar date in America/Indiana/Indianapolis, YYYY-MM-DD. */
  on: string;
  state: string;
  ageGroup: string;
};

const SOURCE_MAX = 80;
const CAMPAIGN_MAX = 80;

function cleanToken(value: string, max: number): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  if (trimmed.includes("@") || /[\r\n|<>]/.test(trimmed)) return null;
  return trimmed;
}

export function affiliateTouchFromSearch(params: URLSearchParams, now: Date): AffiliateTouch | null {
  if (params.get("utm_medium") !== "affiliate") return null;
  const source = cleanToken(params.get("utm_source") ?? "", SOURCE_MAX);
  if (!source) return null;
  const campaign = cleanToken(params.get("utm_campaign") ?? "", CAMPAIGN_MAX) ?? "";
  return {
    source,
    medium: "affiliate",
    campaign,
    landedAt: now.toISOString(),
  };
}

export function affiliateTouchFromUrl(url: string, now: Date): AffiliateTouch | null {
  try {
    return affiliateTouchFromSearch(new URL(url).searchParams, now);
  } catch {
    return null;
  }
}

export function serializeAffiliateCookie(touch: AffiliateTouch): string {
  return [touch.source, touch.medium, touch.campaign, touch.landedAt].map(encodeURIComponent).join("|");
}

export function parseAffiliateCookie(value: string | undefined | null): AffiliateTouch | null {
  if (!value) return null;
  const parts = value.split("|");
  if (parts.length !== 4) return null;
  let source = "";
  let medium = "";
  let campaign = "";
  let landedAt = "";
  try {
    source = decodeURIComponent(parts[0] ?? "");
    medium = decodeURIComponent(parts[1] ?? "");
    campaign = decodeURIComponent(parts[2] ?? "");
    landedAt = decodeURIComponent(parts[3] ?? "");
  } catch {
    return null;
  }
  if (medium !== "affiliate") return null;
  const cleanSource = cleanToken(source, SOURCE_MAX);
  if (!cleanSource) return null;
  const cleanCampaign = campaign ? cleanToken(campaign, CAMPAIGN_MAX) : "";
  if (campaign && cleanCampaign === null) return null;
  if (Number.isNaN(Date.parse(landedAt))) return null;
  return {
    source: cleanSource,
    medium: "affiliate",
    campaign: cleanCampaign ?? "",
    landedAt,
  };
}

/** First affiliate link wins. A later link never replaces it. No stored touch means unattributed. */
export function resolveAffiliateTouch(
  existing: AffiliateTouch | null,
  incoming: AffiliateTouch | null,
): { cookie: AffiliateTouch | null; setCookie: boolean } {
  if (existing) return { cookie: existing, setCookie: false };
  if (!incoming) return { cookie: null, setCookie: false };
  return { cookie: incoming, setCookie: true };
}

export function playerPayoutDecision(input: PlayerPayoutInput, now: Date): PayoutStatus {
  if (input.alreadyVerified) return "verified";
  if (playerIneligibleReason(input) ) return "ineligible";
  const day14 = input.createdAt.getTime() + PLAYER_LIVE_MS;
  if (input.deletedAt && input.deletedAt.getTime() < day14) return "ineligible";
  if (now.getTime() < day14) return "pending";
  if (input.agreementSigned === false) return "pending";
  return "verified";
}

export function playerIneligibleReason(input: PlayerPayoutInput): string | null {
  if (input.alreadyVerified) return null;
  if (input.test) return "test";
  if (input.duplicate) return "duplicate";
  if (input.extraPlayer) return "extra-player";
  if (!AFFILIATE_STATES.includes(input.state.trim().toUpperCase() as (typeof AFFILIATE_STATES)[number])) {
    return "state";
  }
  if (!AFFILIATE_AGE_GROUPS.includes(input.ageGroup as (typeof AFFILIATE_AGE_GROUPS)[number])) {
    return "age";
  }
  return null;
}

export function needPayoutDecision(input: NeedPayoutInput): PayoutStatus {
  if (input.alreadyVerified) return "verified";
  if (input.test || input.removed || input.hidden || input.extraNeed) return "ineligible";
  if (!input.coachApproved) return "pending";
  if (input.agreementSigned === false) return "pending";
  if (input.liveNow || input.closedAfterPosting) return "verified";
  return "pending";
}

export function indianaDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Indiana/Indianapolis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return parts.slice(0, 10);
}

export function indianaMonthKey(date: Date): string {
  return indianaDateKey(date).slice(0, 7);
}

/** A payout month can be marked paid only after that month has ended. */
export function canMarkPayoutMonth(month: string, now: Date): boolean {
  return /^\d{4}-\d{2}$/.test(month) && month < indianaMonthKey(now);
}

function blankReport(source: string): AffiliateSourceReport {
  return {
    source,
    campaigns: [],
    playerSignups: 0,
    playerVerified: 0,
    playerPending: 0,
    coachSignups: 0,
    needsLive: 0,
    needsPending: 0,
    owedCents: 0,
    paidCents: 0,
    payoutMonths: [],
  };
}

/**
 * One row per source. Counts are not capped. Owed is verified and not yet paid.
 * Unattributed rows (empty source) are omitted; they never count.
 * Coach signups are accounts, separate from Need payouts.
 */
export function affiliateReport(input: {
  players: readonly AffiliateLedgerRow[];
  needs: readonly AffiliateLedgerRow[];
  coaches: readonly AffiliateCoachTouch[];
}): AffiliateSourceReport[] {
  const bySource = new Map<string, AffiliateSourceReport>();
  const ensure = (source: string) => {
    let report = bySource.get(source);
    if (!report) {
      report = blankReport(source);
      bySource.set(source, report);
    }
    return report;
  };
  const addCampaign = (report: AffiliateSourceReport, campaign: string) => {
    if (campaign && !report.campaigns.includes(campaign)) report.campaigns.push(campaign);
  };
  for (const row of input.players) {
    if (!row.source || row.kind !== "player") continue;
    const report = ensure(row.source);
    addCampaign(report, row.campaign);
    report.playerSignups += 1;
    if (row.status === "verified") report.playerVerified += 1;
    if (row.status === "pending") report.playerPending += 1;
    addMoney(report, row);
  }
  for (const coach of input.coaches) {
    if (!coach.source) continue;
    const report = ensure(coach.source);
    addCampaign(report, coach.campaign);
    report.coachSignups += 1;
  }
  for (const row of input.needs) {
    if (!row.source || row.kind !== "need") continue;
    const report = ensure(row.source);
    addCampaign(report, row.campaign);
    if (row.status === "verified") report.needsLive += 1;
    if (row.status === "pending") report.needsPending += 1;
    addMoney(report, row);
  }
  return [...bySource.values()].sort((a, b) => a.source.localeCompare(b.source));
}

function addMoney(report: AffiliateSourceReport, row: AffiliateLedgerRow) {
  if (row.status !== "verified") return;
  if (row.paid) {
    report.paidCents += row.amountCents;
    if (row.payoutMonth && !report.payoutMonths.includes(row.payoutMonth)) {
      report.payoutMonths.push(row.payoutMonth);
    }
  } else {
    report.owedCents += row.amountCents;
  }
}

const DIGEST_KIND_LABEL: Record<DigestKind, string> = {
  player_signup: "player signup",
  player_verified: "player verified",
  need_live: "coach Need live",
};

/** Creator notice: type, date, state, and age group only. */
export function digestBody(source: string, items: readonly DigestItem[]): string {
  const lines = items
    .filter((item) => item.source === source)
    .map((item) => `${DIGEST_KIND_LABEL[item.kind]}, ${item.on}, ${item.state}, ${item.ageGroup}`);
  return [
    "Player Pool affiliate digest",
    "",
    "Each line is a type, a date, a state, and an age group.",
    ...lines,
    "",
    "The Player Pool team",
  ].join("\n");
}

export function digestHasPersonalData(text: string): boolean {
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) return true;
  if (/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/.test(text)) return true;
  if (/player\s*#/i.test(text)) return true;
  if (/\b\d{10,}\b/.test(text)) return true;
  return false;
}

/**
 * No creator addresses are on file. This always refuses to send.
 * Do not add addresses here until they are supplied and the privacy policy still matches.
 */
export function creatorDigestDelivery(body: string): {
  sent: false;
  reason: "no_creator_addresses_on_file";
} {
  if (digestHasPersonalData(body)) {
    return { sent: false, reason: "no_creator_addresses_on_file" };
  }
  return { sent: false, reason: "no_creator_addresses_on_file" };
}
