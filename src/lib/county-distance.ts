import { COUNTY_CENTER_DATA } from "@/lib/county-centers-data";

/** "About 45 miles" between county centers. A coach in the same county always matches. */
export const NEARBY_MILES = 45;

const EARTH_RADIUS_MILES = 3958.8;

export type CountyCenter = {
  state: string;
  /** Official county name without the word County, from the Census Gazetteer. */
  name: string;
  lat: number;
  lng: number;
};

/**
 * Lowercase letters and digits only, after dropping a trailing "County" or "Co.", and treating
 * "Saint" as "St". So "St. Joseph", "Saint Joseph County", and "st joseph co" all match, and
 * "De Kalb" matches "DeKalb". Anything else is not guessed at.
 */
export function normalizeCountyName(raw: string): string {
  let value = raw.trim().toLowerCase();
  value = value.replace(/\s+(county|co\.?)$/, "");
  value = value.replace(/^saint\b/, "st");
  return value.replace(/[^a-z0-9]/g, "");
}

let index: Map<string, CountyCenter> | null = null;

function loadIndex(): Map<string, CountyCenter> {
  if (index) return index;
  const next = new Map<string, CountyCenter>();
  for (const line of COUNTY_CENTER_DATA.split("\n")) {
    const [state, name, lat, lng] = line.split("|");
    if (!state || !name || lat === undefined || lng === undefined) continue;
    next.set(`${state}:${normalizeCountyName(name)}`, {
      state,
      name,
      lat: Number(lat),
      lng: Number(lng),
    });
  }
  index = next;
  return next;
}

/** The county a stored state and county text points at, or null when it is not an exact match. */
export function findCounty(state: string, county: string): CountyCenter | null {
  const key = normalizeCountyName(county);
  if (!key) return null;
  return loadIndex().get(`${state.trim().toUpperCase()}:${key}`) ?? null;
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in miles (haversine). */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Same county, or county centers within the radius. */
export function countiesAreNearby(a: CountyCenter, b: CountyCenter, miles = NEARBY_MILES): boolean {
  if (a.state === b.state && a.name === b.name) return true;
  return milesBetween(a, b) <= miles;
}

/** Every Census county whose center is the given county or within the radius. */
export function countiesWithinMiles(center: CountyCenter, miles = NEARBY_MILES): CountyCenter[] {
  const matches: CountyCenter[] = [];
  for (const line of COUNTY_CENTER_DATA.split("\n")) {
    const [state, name, lat, lng] = line.split("|");
    if (!state || !name || lat === undefined || lng === undefined) continue;
    const other: CountyCenter = { state, name, lat: Number(lat), lng: Number(lng) };
    if (countiesAreNearby(center, other, miles)) matches.push(other);
  }
  return matches;
}

/**
 * Coaches whose home-base county is the player's county or within the radius of it.
 * A coach whose state and county cannot be matched to a county is skipped.
 */
export function coachesNearPlayer<T extends { state: string; county: string }>(
  player: CountyCenter,
  coaches: readonly T[],
  miles = NEARBY_MILES,
): T[] {
  return coaches.filter((coach) => {
    const home = findCounty(coach.state, coach.county);
    return home !== null && countiesAreNearby(player, home, miles);
  });
}
