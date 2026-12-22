/**
 * Meta Pixel. Loads and fires only when NEXT_PUBLIC_META_PIXEL_ID is set.
 * Event params never include a child's name, email, phone, town, or Player #.
 */

export const META_PIXEL_ENV = "NEXT_PUBLIC_META_PIXEL_ID";

const PIXEL_ID_RE = /^[0-9]{5,20}$/;

const BLOCKED_PARAM_KEYS = [
  "email",
  "phone",
  "name",
  "fullName",
  "full_name",
  "firstName",
  "lastName",
  "childName",
  "child_name",
  "player",
  "playerId",
  "player_id",
  "playerNumber",
  "player_number",
  "publicNumber",
  "town",
  "city",
  "address",
] as const;

const ALLOWED_PARAM_KEYS = ["age_group", "county", "state", "content_name"] as const;

export type MetaPixelParams = Partial<Record<(typeof ALLOWED_PARAM_KEYS)[number], string>>;

export function metaPixelId(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const value = env[META_PIXEL_ENV]?.trim() ?? "";
  if (!value || !PIXEL_ID_RE.test(value)) return null;
  return value;
}

export function metaPixelEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return metaPixelId(env) !== null;
}

function cleanParam(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 80) return null;
  if (trimmed.includes("@") || /player\s*#/i.test(trimmed)) return null;
  if (/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/.test(trimmed)) return null;
  return trimmed;
}

/** Drop anything that could identify a child. Keep optional age group, county, and state. */
export function sanitizePixelParams(input: Record<string, unknown> | null | undefined): MetaPixelParams {
  const next: MetaPixelParams = {};
  if (!input) return next;
  for (const key of BLOCKED_PARAM_KEYS) {
    if (key in input) {
      // Explicitly ignored.
    }
  }
  for (const key of ALLOWED_PARAM_KEYS) {
    const cleaned = cleanParam(input[key]);
    if (cleaned) next[key] = cleaned;
  }
  return next;
}

export function pixelParamsHavePii(params: Record<string, unknown>): boolean {
  const blob = JSON.stringify(params);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(blob)) return true;
  if (/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/.test(blob)) return true;
  if (/player\s*#/i.test(blob)) return true;
  for (const key of Object.keys(params)) {
    if ((BLOCKED_PARAM_KEYS as readonly string[]).includes(key)) return true;
  }
  return false;
}

export function metaPixelBootstrap(pixelId: string): string {
  return [
    "!function(f,b,e,v,n,t,s)",
    "{if(f.fbq)return;n=f.fbq=function(){n.callMethod?",
    "n.callMethod.apply(n,arguments):n.queue.push(arguments)};",
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';",
    "n.queue=[];t=b.createElement(e);t.async=!0;",
    "t.src=v;s=b.getElementsByTagName(e)[0];",
    "s.parentNode.insertBefore(t,s)}(window, document,'script',",
    "'https://connect.facebook.net/en_US/fbevents.js');",
    `fbq('init',${JSON.stringify(pixelId)});`,
    "fbq('track','PageView');",
  ].join("");
}

export const PIXEL_EVENTS = {
  completeRegistration: "CompleteRegistration",
  playerProfileComplete: "PlayerProfileComplete",
  coachNeedPosted: "CoachNeedPosted",
} as const;
