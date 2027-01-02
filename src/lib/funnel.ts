/**
 * Anonymous sign-up counts. Activation is a visible listing for a parent,
 * and the first search after hand approval for a coach. TEST sessions are excluded.
 * The 50-start / 2-week floor and the January ads gate are notes, not checks.
 */

export const FUNNEL_COOKIE = "pp_funnel";
export const FUNNEL_COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

export const FUNNEL_EVENTS = [
  "start",
  "draft_start",
  "screen1_complete",
  "preview_view",
  "account_start",
  "account_created",
  "listing_visible",
  "listing_published",
  "coach_approved",
  "first_search",
  "dropoff",
  "resume_link_clicked",
  "finish_later_requested",
  "coaches_view",
  "coaches_cta_click",
  "request_metro_view",
  "request_metro_submit",
  "coach_apply_view",
  "coach_application_submitted",
  "board_sticky_cta_click",
] as const;

export const PARENT_DRAFT_FUNNEL_STEPS = [
  "draft_start",
  "screen1_complete",
  "preview_view",
  "account_start",
  "account_created",
  "listing_published",
] as const;

export type ParentDraftFunnelStep = (typeof PARENT_DRAFT_FUNNEL_STEPS)[number];

export type FunnelStepConversion = {
  step: ParentDraftFunnelStep;
  sessions: number;
  conversionFromPrevious: number | null;
};

export type FunnelAudience = "parent" | "coach";
export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];

/** Date the insert dedupe for draft_start and coach starts went live. */
export const FUNNEL_DEDUPE_LIVE_ON = "January 2, 2027";

export const FUNNEL_DEDUPE_NOTE =
  "From January 2, 2027, draft_start and coach starts count once per anonymous pp_funnel session. Repeat beacons, remounts, and retries are ignored on insert. Counts before that date can be inflated, especially from December 31, 2026, when a beacon could mint a new session if the cookie was not visible yet.";

/**
 * Drop-off keeps one row per step. Metro submit keeps the in-state marker in step.
 * Every other event counts once per session, even if a retry sends a different step.
 */
export function funnelEventKeepsStep(event: FunnelEventName): boolean {
  return event === "dropoff" || event === "request_metro_submit";
}

export type FunnelEventRow = {
  sessionKey: string;
  audience: FunnelAudience;
  event: FunnelEventName;
  step: string;
  isTest: boolean;
};

export type FunnelAudienceTotals = {
  starts: number;
  accountCreated: number;
  listingVisible: number;
  coachApproved: number;
  firstSearch: number;
  /** listing visible / starts for parents, first search / starts for coaches. Null when there are no starts. */
  completionRate: number | null;
  dropoff: { step: string; sessions: number }[];
  steps: FunnelStepConversion[];
};

export type FunnelSummary = {
  parent: FunnelAudienceTotals;
  coach: FunnelAudienceTotals;
};

/** Do not judge, kill, or scale before this floor. Documented only. */
export const FUNNEL_JUDGING_FLOOR = {
  starts: 50,
  windowDays: 14,
  note: "Do not judge, kill, or scale this funnel before 50 starts or 2 weeks, whichever is later. This note does not block anything.",
} as const;

/** Do not approve January ad spend before the completion rate is known. Documented only. */
export const JANUARY_ADS_GATE = {
  budgetUsd: 300,
  month: "January",
  note: "Do not approve the $300 January ads spend until the completion rate is known from 50 or more starts and no step is broken. This note does not block anything.",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isFunnelSessionKey(value: string | undefined | null): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** A TEST profile label. "Contest" does not match. Used for coach applications, which have no admin-test flag. */
export function isTestProfileName(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^test\b/i.test(value.trim());
}

export function formatCompletionRate(rate: number | null): string {
  if (rate === null) return "No starts yet";
  const percent = Math.round(rate * 1000) / 10;
  return `${percent}%`;
}

function emptyTotals(): FunnelAudienceTotals {
  return {
    starts: 0,
    accountCreated: 0,
    listingVisible: 0,
    coachApproved: 0,
    firstSearch: 0,
    completionRate: null,
    dropoff: [],
    steps: [],
  };
}

/**
 * Totals exclude any session that has a TEST event.
 * Completion uses the displayed counts: parent = listing visible / starts,
 * coach = first search / starts.
 */
export function summarizeFunnel(rows: readonly FunnelEventRow[]): FunnelSummary {
  const summary: FunnelSummary = { parent: emptyTotals(), coach: emptyTotals() };
  const testSessions = new Set<string>();
  for (const row of rows) {
    if (row.isTest) testSessions.add(`${row.audience}:${row.sessionKey}`);
  }
  const kept = rows.filter((row) => !testSessions.has(`${row.audience}:${row.sessionKey}`));
  for (const audience of ["parent", "coach"] as const) {
    const events = kept.filter((row) => row.audience === audience);
    const sessions = (name: FunnelEventName) =>
      new Set(events.filter((row) => row.event === name).map((row) => row.sessionKey));
    const starts = new Set([...sessions("start"), ...sessions("draft_start")]);
    const listing = sessions("listing_visible");
    const search = sessions("first_search");
    const activated = audience === "parent" ? listing : search;
    const totals = summary[audience];
    totals.starts = starts.size;
    totals.accountCreated = sessions("account_created").size;
    totals.listingVisible = listing.size;
    totals.coachApproved = sessions("coach_approved").size;
    totals.firstSearch = search.size;
    // Match the counts on the admin page: listing visible / starts, or first search / starts.
    const completed = audience === "parent" ? listing.size : search.size;
    totals.completionRate = starts.size === 0 ? null : completed / starts.size;
    const dropoff = new Map<string, number>();
    for (const key of starts) {
      if (activated.has(key)) continue;
      const steps = events.filter((row) => row.sessionKey === key && row.event === "dropoff" && row.step);
      const step = steps.at(-1)?.step ?? "start";
      dropoff.set(step, (dropoff.get(step) ?? 0) + 1);
    }
    totals.dropoff = [...dropoff.entries()]
      .map(([step, sessions]) => ({ step, sessions }))
      .sort((a, b) => b.sessions - a.sessions || a.step.localeCompare(b.step));
    if (audience === "parent") {
      let previous = 0;
      totals.steps = PARENT_DRAFT_FUNNEL_STEPS.map((step) => {
        const count =
          step === "draft_start"
            ? starts.size
            : step === "listing_published"
              ? new Set([...sessions("listing_published"), ...sessions("listing_visible")]).size
              : sessions(step).size;
        const conversionFromPrevious = previous === 0 ? null : count / previous;
        previous = count;
        return { step, sessions: count, conversionFromPrevious };
      });
    }
  }
  return summary;
}
