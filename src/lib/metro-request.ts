/**
 * Request Your Metro waitlist. Public pages show counts only.
 * Emails stay on the admin list and CSV. No child name, age, or account.
 */

import { alreadyOpenQuery, COACH_APPLY_PATH } from "@/lib/coach-apply-path";
import { isLaunchState, launchStateNames } from "@/lib/launch";
import { isUsState, US_STATES, type UsState } from "@/lib/states";
import { utmColumns, type UtmTouch } from "@/lib/utm";

export const METRO_REQUEST_ANCHOR = "request-metro";
export const METRO_COACH_THRESHOLD = 25;
export const METRO_PARENT_THRESHOLD = 50;
export const METRO_PUBLIC_TOP_LIMIT = 8;

export const METRO_BLOCK_LABEL =
  "Outside IN/IL/OH? Request your metro. This does not create an account.";
export const METRO_INTRO =
  "Outside IN/IL/OH? Request your metro. This does not create an account. Player Pool is already open in Indiana, Illinois, and Ohio.";
export const METRO_THRESHOLD_COPY = "A metro opens at 25 coach requests or 50 parent requests.";
export const METRO_CONFIRMATION =
  "You're on the list. This did not create an account. We'll email you when your metro opens. We do not promise a date.";
export const METRO_CONFIRMATION_NEXT =
  "No account was created. If you coach or have a player in Indiana, Illinois, or Ohio, create an account instead. Out-of-state metros stay on this waitlist until they open.";
export const METRO_VALIDATION_MESSAGE =
  "Check the email, metro, and coach or parent choice. Use a real email and a city plus state, like Nashville, TN.";

export const METRO_REQUEST_ROLES = ["coach", "parent"] as const;
export type MetroRequestRole = (typeof METRO_REQUEST_ROLES)[number];

export type MetroFormStatus = "sent" | "invalid" | "limited" | "error" | null;

export function metroFormStatus(value: string | string[] | undefined | null): MetroFormStatus {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "sent" || raw === "invalid" || raw === "limited" || raw === "error") return raw;
  return null;
}

const EMAIL_MAX = 120;
const METRO_MAX = 80;
const CITY_MIN = 2;
const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:]{2,}$/;
const CITY_RE = /^[A-Za-z][A-Za-z .'-]*[A-Za-z.]$|^[A-Za-z]{2,}$/;

const STATE_NAMES: Record<string, UsState> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
};

export type NormalizedMetro = {
  city: string;
  state: UsState;
  metro: string;
  metroKey: string;
};

export type MetroRequestInput = {
  email: string;
  metro: string;
  role: string;
};

export type NormalizedMetroRequest = {
  email: string;
  metro: string;
  metroKey: string;
  role: MetroRequestRole;
};

export type MetroRequestRecord = NormalizedMetroRequest & {
  createdAt: Date;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  landingPage: string | null;
  firstTouchAt: Date | null;
  misrouted: boolean;
};

export type PublicMetroCount = {
  metro: string;
  coaches: number;
  parents: number;
};

export type AdminMetroCount = PublicMetroCount & {
  total: number;
  coachThreshold: number;
  parentThreshold: number;
  coachProgress: number;
  parentProgress: number;
  opened: boolean;
};

export function isMetroRequestRole(value: string): value is MetroRequestRole {
  return (METRO_REQUEST_ROLES as readonly string[]).includes(value);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function collapseSpace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function titleCaseCity(city: string): string {
  return city
    .split(" ")
    .map((word) =>
      word
        .split("-")
        .map((part) => {
          if (!part) return part;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join("-"),
    )
    .join(" ");
}

function parseStateToken(value: string): UsState | null {
  const trimmed = collapseSpace(value);
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (isUsState(upper)) return upper;
  return STATE_NAMES[trimmed.toLowerCase()] ?? null;
}

function splitMetro(raw: string): { city: string; state: string } | null {
  const value = collapseSpace(raw.replace(/,/g, " "));
  if (!value) return null;
  const parts = value.split(" ");
  if (parts.length < 2) return null;

  const last = parts.at(-1) ?? "";
  if (parseStateToken(last)) {
    return { city: parts.slice(0, -1).join(" "), state: last };
  }
  if (parts.length >= 3) {
    const two = `${parts.at(-2)} ${parts.at(-1)}`;
    if (parseStateToken(two)) {
      return { city: parts.slice(0, -2).join(" "), state: two };
    }
  }
  return null;
}

export function normalizeMetro(value: string): NormalizedMetro | null {
  const raw = collapseSpace(value);
  if (!raw || raw.length > METRO_MAX) return null;
  if (raw.includes("@") || EMAIL_RE.test(raw)) return null;
  const split = splitMetro(raw);
  if (!split) return null;
  const state = parseStateToken(split.state);
  if (!state) return null;
  const city = titleCaseCity(collapseSpace(split.city));
  if (city.length < CITY_MIN || city.length > 60) return null;
  if (!CITY_RE.test(city)) return null;
  return {
    city,
    state,
    metro: `${city}, ${state}`,
    metroKey: `${city.toLowerCase()}|${state}`,
  };
}

export function metroStateFromKey(metroKey: string): string {
  const state = metroKey.split("|").at(-1)?.trim().toUpperCase() ?? "";
  return isUsState(state) ? state : "";
}

/** Indiana, Illinois, and Ohio are already open. Those metros are not waitlist requests. */
export function metroIsAlreadyOpen(metroOrState: string): boolean {
  const normalized = normalizeMetro(metroOrState);
  if (normalized) return isLaunchState(normalized.state);
  return isLaunchState(metroOrState);
}

export function metroRequestCountsTowardThreshold(
  row: Pick<NormalizedMetroRequest, "metroKey"> & { misrouted?: boolean },
): boolean {
  if (row.misrouted) return false;
  const state = metroStateFromKey(row.metroKey);
  return Boolean(state) && !isLaunchState(state);
}

export function metroAlreadyOpenCopy(state: string, role: MetroRequestRole): string {
  const names: Record<string, string> = { IN: "Indiana", IL: "Illinois", OH: "Ohio" };
  const name = names[state.trim().toUpperCase()] ?? launchStateNames("or");
  if (role === "parent") {
    return `You're already in — ${name} is open. List your player. This waitlist did not create an account.`;
  }
  return `You're already in — ${name} is open. Create your free coach account. This waitlist did not create an account.`;
}

export function metroAlreadyOpenHref(role: MetroRequestRole, state: string): string {
  const query = alreadyOpenQuery(state);
  return role === "parent" ? `/sign-up${query}` : `${COACH_APPLY_PATH}${query}`;
}

export function metroAlreadyOpenFromQuery(value: string | string[] | undefined | null): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const state = (raw ?? "").trim().toUpperCase();
  return isLaunchState(state) ? state : null;
}

export function metroSubmitFunnelStep(input: {
  state: string;
  inState: boolean;
  role: MetroRequestRole;
}): string {
  return `${input.state}:${input.inState ? "in" : "out"}:${input.role}`.slice(0, 40);
}

export function metroRequestIsValid(input: MetroRequestInput): boolean {
  return normalizeMetroRequest(input) !== null;
}

export function normalizeMetroRequest(input: MetroRequestInput): NormalizedMetroRequest | null {
  const email = normalizeEmail(input.email);
  const metro = normalizeMetro(input.metro);
  const role = input.role.trim().toLowerCase();
  if (email.length < 5 || email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return null;
  if (!metro) return null;
  if (!isMetroRequestRole(role)) return null;
  return { email, metro: metro.metro, metroKey: metro.metroKey, role };
}

/** Same email + metro stays one row. A repeat submit does not add a second count. */
export function rememberMetroRequest(
  existing: readonly NormalizedMetroRequest[],
  incoming: NormalizedMetroRequest,
): { rows: NormalizedMetroRequest[]; inserted: boolean } {
  const duplicate = existing.some(
    (row) => row.email === incoming.email && row.metroKey === incoming.metroKey,
  );
  if (duplicate) return { rows: [...existing], inserted: false };
  return { rows: [...existing, incoming], inserted: true };
}

function countKey(row: Pick<NormalizedMetroRequest, "metroKey" | "metro">): string {
  return row.metroKey || row.metro;
}

export function aggregateMetroCounts(
  rows: readonly (Pick<NormalizedMetroRequest, "metro" | "metroKey" | "role"> & { misrouted?: boolean })[],
): AdminMetroCount[] {
  const map = new Map<string, AdminMetroCount>();
  for (const row of rows) {
    if (!metroRequestCountsTowardThreshold(row)) continue;
    const key = countKey(row);
    let entry = map.get(key);
    if (!entry) {
      entry = {
        metro: row.metro,
        coaches: 0,
        parents: 0,
        total: 0,
        coachThreshold: METRO_COACH_THRESHOLD,
        parentThreshold: METRO_PARENT_THRESHOLD,
        coachProgress: 0,
        parentProgress: 0,
        opened: false,
      };
      map.set(key, entry);
    }
    if (row.role === "coach") entry.coaches += 1;
    else entry.parents += 1;
    entry.total += 1;
  }
  return [...map.values()]
    .map((entry) => ({
      ...entry,
      coachProgress: Math.min(1, entry.coaches / METRO_COACH_THRESHOLD),
      parentProgress: Math.min(1, entry.parents / METRO_PARENT_THRESHOLD),
      opened: entry.coaches >= METRO_COACH_THRESHOLD || entry.parents >= METRO_PARENT_THRESHOLD,
    }))
    .sort((a, b) => b.total - a.total || a.metro.localeCompare(b.metro));
}

export function publicMetroCounts(
  rows: readonly (Pick<NormalizedMetroRequest, "metro" | "metroKey" | "role"> & { misrouted?: boolean })[],
  limit = METRO_PUBLIC_TOP_LIMIT,
): PublicMetroCount[] {
  return aggregateMetroCounts(rows)
    .slice(0, Math.max(0, limit))
    .map(({ metro, coaches, parents }) => ({ metro, coaches, parents }));
}

export function publicMetroCountsHavePii(counts: readonly PublicMetroCount[]): boolean {
  const blob = JSON.stringify(counts);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(blob)) return true;
  if (/"email"|"name"|"phone"/i.test(blob)) return true;
  return counts.some((row) => Object.keys(row).some((key) => !["metro", "coaches", "parents"].includes(key)));
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function metroRequestAdminCsv(rows: readonly MetroRequestRecord[]): string {
  const header = [
    "email",
    "metro",
    "role",
    "created_at",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "landing_page",
    "first_touch_at",
    "misrouted",
  ];
  const lines = [header.join(",")];
  const sorted = [...rows].sort(
    (a, b) => a.metro.localeCompare(b.metro) || a.email.localeCompare(b.email) || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  for (const row of sorted) {
    lines.push(
      [
        row.email,
        row.metro,
        row.role,
        row.createdAt.toISOString(),
        row.utmSource ?? "",
        row.utmMedium ?? "",
        row.utmCampaign ?? "",
        row.utmContent ?? "",
        row.utmTerm ?? "",
        row.landingPage ?? "",
        row.firstTouchAt?.toISOString() ?? "",
        row.misrouted ? "true" : "false",
      ]
        .map((cell) => csvCell(cell))
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function metroRequestUtmColumns(touch: UtmTouch | null) {
  return utmColumns(touch);
}

export function safeMetroReturnPath(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/request-metro";
  const path = raw.split("?")[0]?.split("#")[0] ?? "";
  if (path === "/") return "/";
  if (!/^\/[A-Za-z0-9/_-]+$/.test(path)) return "/request-metro";
  return path;
}

export function metroStatusQuery(
  status: "sent" | "invalid" | "limited" | "error",
): string {
  if (status === "sent") return "metro=sent";
  if (status === "invalid") return "metro=invalid";
  if (status === "limited") return "metro=limited";
  return "metro=error";
}

export { US_STATES };
