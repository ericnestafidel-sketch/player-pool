/**
 * Parent signup draft. Player basics only on Screens 1–2 — no name, email, phone, or photo.
 * The draft lives in localStorage until the parent enters an email on the preview
 * finish-later option or on Screen 3 after Publish.
 */

import { BASEBALL_LEVELS, BASEBALL_POSITIONS, PLAYER_AGE_GROUPS } from "@/lib/coach-options";
import { withIndefiniteArticle } from "@/lib/indefinite-article";
import { BOARD_STATES, canonicalCounty, isBoardState } from "@/lib/counties";
import {
  PICKUP_AGE,
  PICKUP_EVENT,
  isPickupEvent,
  normalizePickupListing,
  pickupSignupFromSearch,
} from "@/lib/cooperstown-pickup";
import { isUsState } from "@/lib/states";

export const PARENT_DRAFT_STORAGE_KEY = "pp_parent_signup_draft";
export const PARENT_DRAFT_VERSION = 1;
export const PARENT_DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const PLAYER_NUMBER_PLACEHOLDER = "Player #___";
export const SCREEN2_PROGRESS = "Step 2 of 3 · Free · No card";
export const SCREEN3_PROGRESS = "Step 3 of 3 · Free · No card";
export const SCREEN3_HEADLINE = "Almost done — where do we send your Player # and team matches?";
export const SCREEN2_CTA = "Publish";
export const GUARDIAN_CONFIRMATION =
  "I am 18 or older and this player's parent or legal guardian. I consent to Player Pool collecting, storing, and showing approved coaches the player information listed in the Privacy Policy (including birth year, county and state, stats, notes, and highlight-video links), and I agree to the Terms and Privacy Policy.";

export const LOOKING_FOR_OPTIONS = [
  { value: "roster", label: "Roster spot" },
  { value: "fill-in", label: "Fill in on weekends" },
  { value: "both", label: "Both" },
] as const;

export const PICKUP_LOOKING_FOR_OPTIONS = [
  { value: "roster", label: "Roster" },
  { value: "sub", label: "Sub" },
  { value: "guest", label: "Cooperstown Pickup Team July 14–20 (guest)" },
] as const;

export const PICKUP_DEFAULT_LOOKING_FOR = "guest" as const;

export type RegularLookingFor = (typeof LOOKING_FOR_OPTIONS)[number]["value"];
export type PickupLookingFor = (typeof PICKUP_LOOKING_FOR_OPTIONS)[number]["value"];
export type LookingFor = RegularLookingFor | PickupLookingFor;

export const LEVEL_NOT_SURE = "Not sure";
export const SCREEN1_LEVELS = [...BASEBALL_LEVELS, LEVEL_NOT_SURE] as const;

export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "ref",
] as const;

export type AttributionKey = (typeof ATTRIBUTION_KEYS)[number];
export type DraftAttribution = Partial<Record<AttributionKey, string>> & {
  landing_page?: string;
  first_touch_at?: string;
};

export type ParentDraftScreen1 = {
  version: typeof PARENT_DRAFT_VERSION;
  listing: "" | typeof PICKUP_EVENT;
  ageGroup: string;
  state: string;
  county: string;
  primaryPosition: string;
  alsoPlays: string[];
  lookingFor: LookingFor | "";
  level: string;
  alsoPlaysSkipped: boolean;
  levelSkipped: boolean;
  attribution: DraftAttribution;
  step: 1 | 2 | 3;
  guardianAgreed: boolean;
  reviewAgreed: boolean;
  rescueOptIn: boolean;
  email: string;
  draftToken: string;
  updatedAt: string;
};

export type Screen1FieldErrors = Partial<
  Record<"listing" | "ageGroup" | "state" | "county" | "primaryPosition" | "lookingFor", string>
>;

const TOKEN_RE = /^[A-Za-z0-9._~-]{1,80}$/;
const CONTACT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/;

export function emptyParentDraftScreen1(now = new Date()): ParentDraftScreen1 {
  return {
    version: PARENT_DRAFT_VERSION,
    listing: "",
    ageGroup: "",
    state: "",
    county: "",
    primaryPosition: "",
    alsoPlays: [],
    lookingFor: "",
    level: "",
    alsoPlaysSkipped: false,
    levelSkipped: false,
    attribution: {},
    step: 1,
    guardianAgreed: false,
    reviewAgreed: false,
    rescueOptIn: false,
    email: "",
    draftToken: "",
    updatedAt: now.toISOString(),
  };
}

/** Same live open-Needs count the board and home pill use. Zero stays honest. */
export function teamsNeedPlayersHeadline(count: number): string {
  const n = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  if (n === 1) return "1 team needs players";
  return `${n} teams need players`;
}

export const SCREEN1_SUBHEAD =
  "First 100 players list free. Only hand-approved coaches see a Player # — never a name, email, or phone.";

export const SCREEN1_PROGRESS = "Step 1 of 3 · Free · No card";

export const SCREEN1_PRIVACY_LINE =
  "Visible only to approved coaches. Location is county and state only. Contact stays in Player Pool messages.";

export const SCREEN1_OPTIONAL_LATER =
  "You can add extra positions and skill level on the next screen, or after the listing is live.";

function cleanToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || CONTACT_RE.test(trimmed) || PHONE_RE.test(trimmed)) return null;
  return TOKEN_RE.test(trimmed) ? trimmed : null;
}

export function attributionFromSearch(
  search: string | URLSearchParams | Record<string, string | string[] | undefined>,
): DraftAttribution {
  const attribution: DraftAttribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    let raw: unknown;
    if (typeof search === "string") {
      raw = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(key);
    } else if (search instanceof URLSearchParams) {
      raw = search.get(key);
    } else {
      const value = search[key];
      raw = Array.isArray(value) ? value[0] : value;
    }
    const token = cleanToken(raw);
    if (token) attribution[key] = token;
  }
  return attribution;
}

export function listingFromSearch(
  search: string | URLSearchParams | Record<string, string | string[] | undefined>,
): "" | typeof PICKUP_EVENT {
  return pickupSignupFromSearch(search) ? PICKUP_EVENT : "";
}

/** Prefill Cooperstown Screen 1 so the parent can confirm 12U and July 14–20 guest. */
function pickupAvailability(value: LookingFor | ""): LookingFor {
  if (value === "roster" || value === "sub" || value === "guest") return value;
  if (value === "fill-in" || value === "both") return PICKUP_DEFAULT_LOOKING_FOR;
  return PICKUP_DEFAULT_LOOKING_FOR;
}

export function withPickupSignupDefaults(draft: ParentDraftScreen1): ParentDraftScreen1 {
  if (draft.listing !== PICKUP_EVENT) return draft;
  return {
    ...draft,
    listing: PICKUP_EVENT,
    ageGroup: draft.ageGroup || PICKUP_AGE,
    lookingFor: pickupAvailability(draft.lookingFor),
  };
}

function cleanLandingPage(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const path = value.trim().split("?")[0]?.split("#")[0] ?? "";
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 200) return undefined;
  return path;
}

function cleanFirstTouchAt(value: unknown): string | undefined {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

/** First captured value wins so a later visit without query params does not drop the original link. */
export function mergeAttribution(saved: DraftAttribution, incoming: DraftAttribution): DraftAttribution {
  const next: DraftAttribution = { ...saved };
  for (const key of ATTRIBUTION_KEYS) {
    if (!next[key] && incoming[key]) next[key] = incoming[key];
  }
  if (!next.landing_page && incoming.landing_page) next.landing_page = incoming.landing_page;
  if (!next.first_touch_at && incoming.first_touch_at) next.first_touch_at = incoming.first_touch_at;
  return next;
}

function allowedAge(value: unknown): string {
  return typeof value === "string" && PLAYER_AGE_GROUPS.includes(value) ? value : "";
}

function allowedState(value: unknown, pickup: boolean): string {
  if (typeof value !== "string") return "";
  const code = value.trim().toUpperCase();
  if (pickup) return isUsState(code) ? code : "";
  return isBoardState(code) ? code : "";
}

function allowedCounty(state: string, value: unknown): string {
  if (!state || typeof value !== "string") return "";
  return canonicalCounty(state, value) ?? "";
}

function allowedPosition(value: unknown): string {
  return typeof value === "string" && (BASEBALL_POSITIONS as readonly string[]).includes(value) ? value : "";
}

function allowedAlsoPlays(primary: string, value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const next: string[] = [];
  for (const item of value) {
    const position = allowedPosition(item);
    if (!position || position === primary || seen.has(position)) continue;
    seen.add(position);
    next.push(position);
  }
  return next;
}

function allowedLookingFor(value: unknown, pickup = false): LookingFor | "" {
  if (LOOKING_FOR_OPTIONS.some((option) => option.value === value)) return value as RegularLookingFor;
  if (pickup && PICKUP_LOOKING_FOR_OPTIONS.some((option) => option.value === value)) {
    return value as PickupLookingFor;
  }
  return "";
}

function allowedLevel(value: unknown): string {
  return typeof value === "string" && (SCREEN1_LEVELS as readonly string[]).includes(value) ? value : "";
}

function allowedAttribution(value: unknown): DraftAttribution {
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, string | string[] | undefined>;
  const attribution = attributionFromSearch(record);
  const landing = cleanLandingPage(Array.isArray(record.landing_page) ? record.landing_page[0] : record.landing_page);
  const firstTouch = cleanFirstTouchAt(
    Array.isArray(record.first_touch_at) ? record.first_touch_at[0] : record.first_touch_at,
  );
  if (landing) attribution.landing_page = landing;
  if (firstTouch) attribution.first_touch_at = firstTouch;
  return attribution;
}

export function parseParentDraftScreen1(value: unknown, now = new Date()): ParentDraftScreen1 {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const listing = normalizePickupListing(raw.listing) || (isPickupEvent(raw.pickupEvent) ? PICKUP_EVENT : "");
  const pickup = listing === PICKUP_EVENT;
  const state = allowedState(raw.state, pickup);
  const primaryPosition = allowedPosition(raw.primaryPosition);
  return {
    version: PARENT_DRAFT_VERSION,
    listing,
    ageGroup: allowedAge(raw.ageGroup),
    state,
    county: allowedCounty(state, raw.county),
    primaryPosition,
    alsoPlays: allowedAlsoPlays(primaryPosition, raw.alsoPlays),
    lookingFor: allowedLookingFor(raw.lookingFor, pickup),
    level: allowedLevel(raw.level),
    alsoPlaysSkipped: raw.alsoPlaysSkipped === true && allowedAlsoPlays(primaryPosition, raw.alsoPlays).length === 0,
    levelSkipped: raw.levelSkipped === true && allowedLevel(raw.level) === "",
    attribution: allowedAttribution(raw.attribution),
    step: raw.step === 2 || raw.step === 3 ? raw.step : 1,
    guardianAgreed: raw.guardianAgreed === true,
    reviewAgreed: raw.reviewAgreed === true,
    rescueOptIn: raw.rescueOptIn === true,
    email: allowedDraftEmail(raw.email),
    draftToken: allowedDraftToken(raw.draftToken),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now.toISOString(),
  };
}

function allowedDraftEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "";
  return email;
}

function allowedDraftToken(value: unknown): string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{20,}$/.test(value) ? value : "";
}

export function parentDraftExpired(draft: Pick<ParentDraftScreen1, "updatedAt">, now = new Date()): boolean {
  const updated = Date.parse(draft.updatedAt);
  if (!Number.isFinite(updated)) return true;
  return now.getTime() - updated > PARENT_DRAFT_MAX_AGE_MS;
}

export function readParentDraftScreen1(
  storage: Pick<Storage, "getItem" | "removeItem"> | null | undefined,
  now = new Date(),
): ParentDraftScreen1 {
  if (!storage) return emptyParentDraftScreen1(now);
  try {
    const raw = storage.getItem(PARENT_DRAFT_STORAGE_KEY);
    if (!raw) return emptyParentDraftScreen1(now);
    const parsed = parseParentDraftScreen1(JSON.parse(raw) as unknown, now);
    if (parentDraftExpired(parsed, now)) {
      try {
        storage.removeItem?.(PARENT_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore a blocked store.
      }
      return emptyParentDraftScreen1(now);
    }
    return parsed;
  } catch {
    return emptyParentDraftScreen1(now);
  }
}

export function writeParentDraftScreen1(
  storage: Pick<Storage, "setItem"> | null | undefined,
  draft: ParentDraftScreen1,
  now = new Date(),
): ParentDraftScreen1 {
  const next = parseParentDraftScreen1({ ...draft, updatedAt: now.toISOString() }, now);
  if (!storage || !next.guardianAgreed) return next;
  try {
    storage.setItem(PARENT_DRAFT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full quota should not block the form.
  }
  return next;
}

export function screen1FieldErrors(draft: ParentDraftScreen1): Screen1FieldErrors {
  const errors: Screen1FieldErrors = {};
  if (!allowedAge(draft.ageGroup)) errors.ageGroup = "Choose an age group.";
  const pickup = draft.listing === PICKUP_EVENT;
  if (!allowedState(draft.state, pickup)) {
    errors.state = pickup ? "Choose a state." : "Choose Indiana, Illinois, or Ohio.";
  }
  if (!allowedCounty(draft.state, draft.county)) errors.county = "Choose a county.";
  if (!allowedPosition(draft.primaryPosition)) errors.primaryPosition = "Choose a primary position.";
  if (!allowedLookingFor(draft.lookingFor, pickup)) {
    errors.lookingFor = pickup ? "Choose availability." : "Choose what this player is looking for.";
  }
  return errors;
}

export function screen1IsComplete(draft: ParentDraftScreen1): boolean {
  return Object.keys(screen1FieldErrors(draft)).length === 0;
}

export function lookingForLabel(value: LookingFor | ""): string {
  return (
    LOOKING_FOR_OPTIONS.find((option) => option.value === value)?.label ??
    PICKUP_LOOKING_FOR_OPTIONS.find((option) => option.value === value)?.label ??
    ""
  );
}

export function statusFromLookingFor(value: LookingFor | ""): "full" | "pickup" | "not" {
  if (value === "fill-in" || value === "sub" || value === "guest") return "pickup";
  if (value === "roster" || value === "both") return "full";
  return "not";
}

export function isKnownLookingFor(
  value: string | null | undefined,
): value is LookingFor {
  return value === "roster" || value === "fill-in" || value === "both" || value === "sub" || value === "guest";
}

export function lookingForFromStatus(status: string): LookingFor | null {
  if (status === "pickup") return "fill-in";
  if (status === "full") return "roster";
  return null;
}

export function draftPositions(draft: Pick<ParentDraftScreen1, "primaryPosition" | "alsoPlays">): string[] {
  return [draft.primaryPosition, ...draft.alsoPlays].filter(Boolean);
}

export function draftSkillLevels(draft: Pick<ParentDraftScreen1, "level">): string[] {
  if (!draft.level || draft.level === LEVEL_NOT_SURE) return [];
  return [draft.level];
}

export function nearbyNeedsLine(count: number, ageGroup: string, position = ""): string | null {
  const n = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  if (!ageGroup) return null;
  if (n <= 0) {
    return "No teams near you are looking for this player right now. Coaches get alerts when new players list.";
  }
  const role = position.trim() ? position.trim().toLowerCase() : "player";
  const who = withIndefiniteArticle(`${ageGroup} ${role}`);
  if (n === 1) return `1 team near you is looking for ${who}`;
  return `${n} teams near you are looking for ${who}`;
}

/** A live remaining-spot count. Null means unknown — never treat that as 0. */
export function verifiedFreeSpots(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.trunc(value);
}

export function freeSpotsLine(spotsLeft: number): string {
  const n = verifiedFreeSpots(spotsLeft) ?? 0;
  return `First 100 players list free for Spring 2027 — ${n} free spots left.`;
}

export function clearParentDraftScreen1(
  storage: Pick<Storage, "removeItem"> | null | undefined,
): void {
  try {
    storage?.removeItem(PARENT_DRAFT_STORAGE_KEY);
  } catch {
    // Private mode should not block publish.
  }
}

export { BOARD_STATES, PLAYER_AGE_GROUPS, BASEBALL_POSITIONS };
