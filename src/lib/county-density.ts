import { canonicalCounty, normalizeCountyName } from "@/lib/counties";

/** Counties need this many open Needs before they appear on the density strip. */
export const COUNTY_DENSITY_MIN_OPENINGS = 2;

/** The strip lists at most this many counties. */
export const COUNTY_DENSITY_TOP = 5;

/** The strip is hidden unless at least this many counties qualify. */
export const COUNTY_DENSITY_MIN_COUNTIES = 2;

export type CountyDensityNeed = {
  county: string | null;
  state: string;
};

export type CountyDensityRow = {
  county: string;
  state: string;
  openings: number;
};

/**
 * Official "Cook County, IL" label. Stored county values stay unchanged; this is display-only.
 * "Cook", "Cook County", and "cook co." all render the same way.
 */
export function countyDensityPlace(county: string, state: string): string {
  const official = canonicalCounty(state, county);
  const name = (official ?? county.trim().replace(/\s+(county|co\.?)$/i, "")).trim();
  return name + " County, " + state.trim().toUpperCase();
}

function densityKey(state: string, county: string): string | null {
  const code = state.trim().toUpperCase();
  if (!code) return null;
  const official = canonicalCounty(code, county);
  if (!official) return null;
  return code + ":" + normalizeCountyName(official);
}

/**
 * Group open Needs by county and state. "Cook" and "Cook County" count as one county.
 * Needs whose county is missing or not a real county in that state are skipped.
 * Only county and state are read.
 */
export function countyDensityRows(needs: readonly CountyDensityNeed[]): CountyDensityRow[] {
  const groups = new Map<string, CountyDensityRow>();
  for (const need of needs) {
    const county = need.county?.trim() ?? "";
    const state = need.state.trim().toUpperCase();
    if (!county || !state) continue;
    const key = densityKey(state, county);
    if (!key) continue;
    const official = canonicalCounty(state, county);
    if (!official) continue;
    const current = groups.get(key);
    if (current) {
      current.openings += 1;
    } else {
      groups.set(key, { county: official, state, openings: 1 });
    }
  }
  return [...groups.values()];
}

function compareCountyDensity(a: CountyDensityRow, b: CountyDensityRow): number {
  if (b.openings !== a.openings) return b.openings - a.openings;
  const byCounty = a.county.localeCompare(b.county);
  if (byCounty !== 0) return byCounty;
  return a.state.localeCompare(b.state);
}

/**
 * Top counties by open Need count. Counties with fewer than 2 open Needs are dropped.
 * Ties break alphabetically by county, then state. At most five rows.
 */
export function topCountyDensity(needs: readonly CountyDensityNeed[]): CountyDensityRow[] {
  return countyDensityRows(needs)
    .filter((row) => row.openings >= COUNTY_DENSITY_MIN_OPENINGS)
    .sort(compareCountyDensity)
    .slice(0, COUNTY_DENSITY_TOP);
}

function formatCountyDensityRow(row: CountyDensityRow): string {
  return countyDensityPlace(row.county, row.state) + " — " + row.openings + " openings";
}

/**
 * Live county density line for the board header, or null when fewer than two counties
 * have 2+ open Needs. County and state only.
 */
export function countyDensityStrip(needs: readonly CountyDensityNeed[]): string | null {
  const rows = topCountyDensity(needs);
  if (rows.length < COUNTY_DENSITY_MIN_COUNTIES) return null;
  return rows.map(formatCountyDensityRow).join(" · ");
}
