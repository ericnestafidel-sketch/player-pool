/**
 * First-party signup source tracking (for example the Perfect Game QR code at /pg).
 * No third-party analytics. Only a short allowlisted source code is stored.
 */

export const SIGNUP_SOURCE_COOKIE = "pp_ref";
/** 30 days. */
export const SOURCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/** pg: Perfect Game link. seo-indy12u, seo-chicago12u, seo-cincinnati12u, and seo-guest: public landing pages. */
export const SIGNUP_SOURCES = [
  "pg",
  "seo-indy12u",
  "seo-chicago12u",
  "seo-cincinnati12u",
  "seo-guest",
  "michael-cooperstown",
] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

export const HEARD_ABOUT_OPTIONS = [
  { value: "perfect_game", label: "Perfect Game" },
  { value: "facebook", label: "Facebook" },
  { value: "coach_team", label: "Coach or team" },
  { value: "friend", label: "Friend" },
  { value: "other", label: "Other" },
] as const;
export type HeardAbout = (typeof HEARD_ABOUT_OPTIONS)[number]["value"];

export function normalizeSignupSource(value: unknown): SignupSource | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase();
  return (SIGNUP_SOURCES as readonly string[]).includes(code) ? (code as SignupSource) : null;
}

export function normalizeHeardAbout(value: unknown): HeardAbout | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase();
  return HEARD_ABOUT_OPTIONS.some((option) => option.value === code) ? (code as HeardAbout) : null;
}

export function signupSourceLabel(code: string | null): string {
  if (code === "pg") return "Perfect Game link (/pg)";
  if (code === "seo-indy12u") return "Indianapolis 12U page (/indianapolis-12u)";
  if (code === "seo-chicago12u") return "Chicago 12U page (/chicago-12u)";
  if (code === "seo-cincinnati12u") return "Cincinnati 12U page (/cincinnati-12u)";
  if (code === "seo-guest") return "Guest players page (/guest-players)";
  if (code === "michael-cooperstown") return "Cooperstown Pickup (ref=michael-cooperstown)";
  return "Direct or other";
}

export function heardAboutLabel(code: string | null): string {
  return HEARD_ABOUT_OPTIONS.find((option) => option.value === code)?.label ?? "No answer";
}
