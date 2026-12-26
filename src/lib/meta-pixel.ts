/**
 * Meta Pixel. Loads only when NEXT_PUBLIC_META_PIXEL_ID is set, and only on
 * signed-out public marketing pages. Never send player age, county, or state.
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
  "age_group",
  "ageGroup",
  "county",
  "state",
  "metro",
  "metroKey",
  "metro_key",
] as const;

/** Signed-out marketing pages only. Sign-up, profiles, messages, reports, and signed-in pages stay off. */
export const META_PIXEL_MARKETING_PATHS = [
  "/",
  "/pricing",
  "/coaches",
  "/coaches/how-approval-works",
  "/indianapolis-12u",
  "/chicago-12u",
  "/cincinnati-12u",
  "/guest-players",
] as const;

const BLOCKED_PREFIXES = [
  "/admin",
  "/parent",
  "/coach",
  "/players",
  "/sign-in",
  "/sign-up",
  "/contact",
  "/verify-email",
  "/continue",
  "/resume",
  "/board",
  "/request-metro",
  "/privacy",
  "/terms",
  "/conduct",
];

export type MetaPixelParams = Record<string, never>;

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

export function isMetaPixelMarketingPath(pathname: string): boolean {
  const path = pathname.split("?")[0]?.replace(/\/+$/, "") || "/";
  if (BLOCKED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return false;
  return (META_PIXEL_MARKETING_PATHS as readonly string[]).includes(path);
}

/** Drop every event param. Age group, county, and state are not sent to Meta. */
export function sanitizePixelParams(
  input: Record<string, unknown> | null | undefined,
): MetaPixelParams {
  void input;
  return {};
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
