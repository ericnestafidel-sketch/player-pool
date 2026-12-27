import { COUNTY_CENTER_DATA } from "@/lib/county-centers-data";
import { findCounty, normalizeCountyName } from "@/lib/county-distance";

/** The states the Needs Board is open in. */
export const BOARD_STATES = ["IN", "IL", "OH"] as const;
export type BoardState = (typeof BOARD_STATES)[number];

export const BOARD_STATE_NAMES: Record<BoardState, string> = {
  IN: "Indiana",
  IL: "Illinois",
  OH: "Ohio",
};

export function isBoardState(value: string): value is BoardState {
  return (BOARD_STATES as readonly string[]).includes(value);
}

/** Official county names (Census Gazetteer, no "County") for one state, in alphabetical order. */
export function countiesForState(state: string): string[] {
  const code = state.trim().toUpperCase();
  const names: string[] = [];
  for (const line of COUNTY_CENTER_DATA.split("\n")) {
    const [st, name] = line.split("|");
    if (st === code && name) names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b));
}

/** Every county name across the three launch states, lowercase, for note checks. */
export function allCountyNames(): string[] {
  const seen = new Set<string>();
  for (const line of COUNTY_CENTER_DATA.split("\n")) {
    const [state, name] = line.split("|");
    if (state && isBoardState(state) && name) seen.add(name.toLowerCase());
  }
  return [...seen];
}

/** Dropdown label. Parish, Borough, Census Area, and city names already include their kind. */
export function countyOptionLabel(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  if (/\b(parish|borough|census area|city and borough|municipality|city)\b/i.test(trimmed)) return trimmed;
  return `${trimmed} County`;
}

/**
 * The official county name for a state and typed or chosen county, or null when it is not a county in
 * that state. "Boone", "boone county", and "Boone Co." all give "Boone".
 */
export function canonicalCounty(state: string, county: string): string | null {
  return findCounty(state, county)?.name ?? null;
}

export { normalizeCountyName };
