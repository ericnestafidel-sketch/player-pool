/**
 * Cooperstown Pickup Combo for July 14–20, 2027.
 * Core Player Pool stays Indiana, Illinois, and Ohio. This event is the
 * nationwide exception: 12U, 10 spots, first-party ref michael-cooperstown.
 * Public copy never includes a child's name, photo, email, or phone.
 */

import { isUsState } from "@/lib/states";

export const PICKUP_EVENT = "cooperstown-july14";
export const PICKUP_LISTING_LABEL = "Cooperstown Pickup Team July 14-20";
export const PICKUP_LISTING_REGULAR = "regular";
export const PICKUP_COACH_INVITE = "michael";
export const PICKUP_REF = "michael-cooperstown";
export const PICKUP_LANDING_PATH = "/pickup/cooperstown-july14";
export const PICKUP_COACH_APPLY_PATH = "/coach/apply?pickup=michael";
export const PICKUP_SIGNUP_QUERY = "pickup=cooperstown-july14&ref=michael-cooperstown";
export const PICKUP_SIGNUP_PATH = `/sign-up?${PICKUP_SIGNUP_QUERY}`;
export const PICKUP_STARTS_ON = "2027-07-14";
export const PICKUP_ENDS_ON = "2027-07-20";
export const PICKUP_DATES_LABEL = "July 14–20, 2027";
export const PICKUP_AGE = "12U";
export const PICKUP_SPOTS = 10;
export const PICKUP_COUNTY = "Otsego";
export const PICKUP_STATE = "NY";
export const PICKUP_EVENT_NAME = "Cooperstown";
export const PICKUP_BADGE = "Cooperstown Pickup";
export const PICKUP_LOGO_SRC = "/dreaming-dawgs-logo.jpeg";
export const PICKUP_LOGO_ALT = "The Dreaming Dawgs Foundation Inc. logo";
export const PICKUP_TEAM_CREDIT = "Michael Wraa / The Dreaming Dawgs";
export const PICKUP_INVITE_COOKIE = "pp_pickup_invite";
export const PICKUP_FUNNEL_STEP = "cooperstown-july14";

export function isPickupInvite(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === PICKUP_COACH_INVITE;
}

export function isPickupEvent(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === PICKUP_EVENT;
}

export function normalizePickupListing(value: unknown): typeof PICKUP_EVENT | "" {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed === PICKUP_LISTING_REGULAR) return "";
  if (trimmed === PICKUP_EVENT || trimmed === PICKUP_LISTING_LABEL) return PICKUP_EVENT;
  return "";
}

function searchValue(
  search: string | URLSearchParams | Record<string, string | string[] | undefined>,
  key: string,
): unknown {
  if (typeof search === "string") {
    return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(key);
  }
  if (search instanceof URLSearchParams) return search.get(key);
  const value = search[key];
  return Array.isArray(value) ? value[0] : value;
}

export function pickupListingFromSearch(
  search: string | URLSearchParams | Record<string, string | string[] | undefined>,
): boolean {
  return isPickupEvent(searchValue(search, "pickup"));
}

/** Cooperstown parent sign-up: landing query, pickup flag, or first-party ref. */
export function pickupSignupFromSearch(
  search: string | URLSearchParams | Record<string, string | string[] | undefined>,
): boolean {
  if (pickupListingFromSearch(search)) return true;
  const ref = searchValue(search, "ref");
  return typeof ref === "string" && ref.trim().toLowerCase() === PICKUP_REF;
}

export function pickupSignupHref(): string {
  return PICKUP_SIGNUP_PATH;
}

export function pickupSpotsLeft(
  need: { playersNeeded?: number | null; spotsFilled?: number | null } | null | undefined,
): number {
  if (!need) return PICKUP_SPOTS;
  const total = Number.isFinite(need.playersNeeded) ? Math.max(0, Math.trunc(need.playersNeeded ?? 0)) : PICKUP_SPOTS;
  const filled = Number.isFinite(need.spotsFilled) ? Math.max(0, Math.trunc(need.spotsFilled ?? 0)) : 0;
  const spots = total > 0 ? total : PICKUP_SPOTS;
  return Math.max(0, spots - filled);
}

export function pickupSpotsCopy(left: number): string {
  const count = Number.isFinite(left) && left > 0 ? Math.trunc(left) : 0;
  if (count === 1) return "1 spot left";
  return `${count} spots left`;
}

export function pickupFitsPlayer(player: { ageGroup: string; pickupEvent?: string | null }): boolean {
  return isPickupEvent(player.pickupEvent) && player.ageGroup.trim() === PICKUP_AGE;
}

export function isPickupPlayerState(state: string, pickupEvent: unknown): boolean {
  const code = state.trim().toUpperCase();
  if (!isUsState(code)) return false;
  return isPickupEvent(pickupEvent);
}

export function pickupNeedDefaults() {
  return {
    ageGroup: PICKUP_AGE,
    state: PICKUP_STATE,
    county: PICKUP_COUNTY,
    eventName: PICKUP_EVENT_NAME,
    startsOn: PICKUP_STARTS_ON,
    endsOn: PICKUP_ENDS_ON,
    playersNeeded: String(PICKUP_SPOTS),
    pickupEvent: PICKUP_EVENT,
    fillIn: true,
  };
}

export const PICKUP_ALERT_SUBJECT = "A new Cooperstown Pickup player matches your Need";

export function pickupAlertCopy(input: {
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  county: string;
  state: string;
  playerLink: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const lines = [
    "A new player listed for the Cooperstown Pickup Team (July 14–20, 2027) on Player Pool.",
    "",
  ];
  if (/^\d{1,2}U\+?$/.test(input.ageGroup)) lines.push(`Age group: ${input.ageGroup}`);
  if (input.positions.length > 0) lines.push(`Position(s): ${input.positions.join(", ")}`);
  if (input.skillLevels.length > 0) lines.push(`Skill level: ${input.skillLevels.join(", ")}`);
  lines.push(`Area: ${input.county} Co., ${input.state}`);
  lines.push(
    "",
    "Log in to see the profile and message the family through Player Pool:",
    input.playerLink,
    "",
    "You get this because you are the approved Cooperstown Pickup coach. To stop these emails, use this link:",
    input.unsubscribeUrl,
    "",
    "The Player Pool team",
  );
  return { subject: PICKUP_ALERT_SUBJECT, text: lines.join("\n") };
}
