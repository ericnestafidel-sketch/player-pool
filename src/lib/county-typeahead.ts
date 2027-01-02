/**
 * County type-ahead filtering. Results stay inside the chosen state's Census counties.
 * Towns and street addresses are never suggested.
 */

import { canonicalCounty, countiesForState, countyOptionLabel } from "@/lib/counties";
import { normalizeCountyName } from "@/lib/county-distance";

export const COUNTY_PICK_FROM_LIST = "Pick your county from the list";

function queryKey(query: string): string {
  return normalizeCountyName(query);
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/\b(county|co)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function countyMatches(name: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const label = countyOptionLabel(name).toLowerCase();
  const official = name.toLowerCase();
  if (official.includes(needle) || label.includes(needle)) return true;
  const normalizedNeedle = queryKey(query);
  const normalizedName = normalizeCountyName(name);
  if (normalizedNeedle && (normalizedName.includes(normalizedNeedle) || normalizedName.startsWith(normalizedNeedle))) {
    return true;
  }
  const queryTokens = tokens(query);
  const nameTokens = tokens(name);
  return queryTokens.length > 0 && queryTokens.every((part) => nameTokens.some((token) => token.startsWith(part)));
}

function rankCounty(name: string, query: string): number {
  const needle = query.trim().toLowerCase();
  if (!needle) return 2;
  const official = name.toLowerCase();
  const label = countyOptionLabel(name).toLowerCase();
  if (official.startsWith(needle) || label.startsWith(needle)) return 0;
  const normalizedNeedle = queryKey(query);
  if (normalizedNeedle && normalizeCountyName(name).startsWith(normalizedNeedle)) return 0;
  return 1;
}

/** Counties in `state` whose name matches `query`. Empty query returns the full state list. */
export function filterCountiesForState(state: string, query: string): string[] {
  const counties = countiesForState(state);
  const matched = counties.filter((name) => countyMatches(name, query));
  return matched.sort((a, b) => {
    const rank = rankCounty(a, query) - rankCounty(b, query);
    if (rank !== 0) return rank;
    return a.localeCompare(b);
  });
}

/** True when `county` is an official county in `state`. */
export function isCountyInState(state: string, county: string): boolean {
  if (!state || !county) return false;
  return countiesForState(state).includes(county);
}

/**
 * Resolve typed county text without waiting for a suggestion tap.
 * Exact names match with or without "County". A prefix is accepted only when it matches one county.
 */
export function resolveTypedCounty(state: string, typed: string): string | null {
  const query = typed.trim();
  if (!state || !query) return null;
  const exact = canonicalCounty(state, query);
  if (exact) return exact;
  const needle = normalizeCountyName(query);
  if (!needle) return null;
  const prefixMatches = countiesForState(state).filter((name) => normalizeCountyName(name).startsWith(needle));
  return prefixMatches.length === 1 ? (prefixMatches[0] ?? null) : null;
}
