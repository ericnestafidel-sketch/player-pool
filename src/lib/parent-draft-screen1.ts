/**
 * Phase A parent signup Screen 1. Anonymous player basics only — no name, email, phone, or photo.
 * The live /sign-up flow is unchanged; this draft lives in localStorage for the preview route.
 */

import { BASEBALL_LEVELS, BASEBALL_POSITIONS, PLAYER_AGE_GROUPS } from "@/lib/coach-options";
import { BOARD_STATES, canonicalCounty, isBoardState } from "@/lib/counties";

export const PARENT_DRAFT_STORAGE_KEY = "pp_parent_signup_draft";
export const PARENT_DRAFT_VERSION = 1;

export const LOOKING_FOR_OPTIONS = [
  { value: "roster", label: "Roster spot" },
  { value: "fill-in", label: "Fill in on weekends" },
  { value: "both", label: "Both" },
] as const;

export type LookingFor = (typeof LOOKING_FOR_OPTIONS)[number]["value"];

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
export type DraftAttribution = Partial<Record<AttributionKey, string>>;

export type ParentDraftScreen1 = {
  version: typeof PARENT_DRAFT_VERSION;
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
  updatedAt: string;
};

export type Screen1FieldErrors = Partial<
  Record<"ageGroup" | "state" | "county" | "primaryPosition" | "lookingFor", string>
>;

const TOKEN_RE = /^[A-Za-z0-9._~-]{1,80}$/;
const CONTACT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/;

export function emptyParentDraftScreen1(now = new Date()): ParentDraftScreen1 {
  return {
    version: PARENT_DRAFT_VERSION,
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
  "List your player free. No name or contact info is ever shown — coaches see a Player #.";

export const SCREEN1_PROGRESS = "Step 1 of 3 · Free · No card";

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

/** First captured value wins so a later visit without query params does not drop the original link. */
export function mergeAttribution(saved: DraftAttribution, incoming: DraftAttribution): DraftAttribution {
  const next: DraftAttribution = { ...saved };
  for (const key of ATTRIBUTION_KEYS) {
    if (!next[key] && incoming[key]) next[key] = incoming[key];
  }
  return next;
}

function allowedAge(value: unknown): string {
  return typeof value === "string" && PLAYER_AGE_GROUPS.includes(value) ? value : "";
}

function allowedState(value: unknown): string {
  if (typeof value !== "string") return "";
  const code = value.trim().toUpperCase();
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

function allowedLookingFor(value: unknown): LookingFor | "" {
  return LOOKING_FOR_OPTIONS.some((option) => option.value === value) ? (value as LookingFor) : "";
}

function allowedLevel(value: unknown): string {
  return typeof value === "string" && (SCREEN1_LEVELS as readonly string[]).includes(value) ? value : "";
}

function allowedAttribution(value: unknown): DraftAttribution {
  if (!value || typeof value !== "object") return {};
  return attributionFromSearch(value as Record<string, string | string[] | undefined>);
}

export function parseParentDraftScreen1(value: unknown, now = new Date()): ParentDraftScreen1 {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const state = allowedState(raw.state);
  const primaryPosition = allowedPosition(raw.primaryPosition);
  return {
    version: PARENT_DRAFT_VERSION,
    ageGroup: allowedAge(raw.ageGroup),
    state,
    county: allowedCounty(state, raw.county),
    primaryPosition,
    alsoPlays: allowedAlsoPlays(primaryPosition, raw.alsoPlays),
    lookingFor: allowedLookingFor(raw.lookingFor),
    level: allowedLevel(raw.level),
    alsoPlaysSkipped: raw.alsoPlaysSkipped === true && allowedAlsoPlays(primaryPosition, raw.alsoPlays).length === 0,
    levelSkipped: raw.levelSkipped === true && allowedLevel(raw.level) === "",
    attribution: allowedAttribution(raw.attribution),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now.toISOString(),
  };
}

export function readParentDraftScreen1(
  storage: Pick<Storage, "getItem"> | null | undefined,
  now = new Date(),
): ParentDraftScreen1 {
  if (!storage) return emptyParentDraftScreen1(now);
  try {
    const raw = storage.getItem(PARENT_DRAFT_STORAGE_KEY);
    if (!raw) return emptyParentDraftScreen1(now);
    return parseParentDraftScreen1(JSON.parse(raw) as unknown, now);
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
  if (!storage) return next;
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
  if (!allowedState(draft.state)) errors.state = "Choose Indiana, Illinois, or Ohio.";
  if (!allowedCounty(draft.state, draft.county)) errors.county = "Choose a county.";
  if (!allowedPosition(draft.primaryPosition)) errors.primaryPosition = "Choose a primary position.";
  if (!allowedLookingFor(draft.lookingFor)) errors.lookingFor = "Choose what this player is looking for.";
  return errors;
}

export function screen1IsComplete(draft: ParentDraftScreen1): boolean {
  return Object.keys(screen1FieldErrors(draft)).length === 0;
}

export function lookingForLabel(value: LookingFor | ""): string {
  return LOOKING_FOR_OPTIONS.find((option) => option.value === value)?.label ?? "";
}

export { BOARD_STATES, PLAYER_AGE_GROUPS, BASEBALL_POSITIONS };
