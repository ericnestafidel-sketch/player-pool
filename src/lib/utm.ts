/**
 * First-touch campaign attribution for ads and other tagged links.
 * Independent of the 90-day `pp_aff` creator cookie. First valid touch wins.
 * Values are campaign tags only: never a name, email, phone, town, or Player #.
 */

export const UTM_COOKIE = "pp_utm";
export const UTM_STORAGE_KEY = "pp_utm";
/** 60 days. Long enough to cover the sign-up flow and the January ads window. */
export const UTM_COOKIE_MAX_AGE = 60 * 60 * 24 * 60;
export const UTM_MAX_AGE_MS = UTM_COOKIE_MAX_AGE * 1000;

export const UTM_PARAM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type UtmParamKey = (typeof UTM_PARAM_KEYS)[number];

export type UtmTouch = {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  utm_term: string;
  landing_page: string;
  first_touch_at: string;
};

const TOKEN_MAX = 80;
const LANDING_MAX = 200;
const CONTACT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/;

function cleanToken(value: unknown, max = TOKEN_MAX): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return "";
  if (trimmed.includes("@") || CONTACT_RE.test(trimmed) || PHONE_RE.test(trimmed)) return "";
  if (/[\r\n|<>]/.test(trimmed)) return "";
  return trimmed;
}

export function cleanLandingPage(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "";
  const path = trimmed.split("?")[0]?.split("#")[0] ?? "";
  if (!path || path.length > LANDING_MAX) return "";
  if (/[\r\n|<>]/.test(path)) return "";
  return path;
}

function cleanTimestamp(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return "";
  return new Date(parsed).toISOString();
}

export function utmTouchIsFresh(touch: UtmTouch, now = new Date()): boolean {
  const landed = Date.parse(touch.first_touch_at);
  if (Number.isNaN(landed)) return false;
  return now.getTime() - landed <= UTM_MAX_AGE_MS && landed - now.getTime() <= 60 * 60 * 1000;
}

export function hasUtmParams(touch: Pick<UtmTouch, UtmParamKey> | null | undefined): boolean {
  if (!touch) return false;
  return UTM_PARAM_KEYS.some((key) => Boolean(touch[key]));
}

export function emptyUtmTouch(now = new Date(), landingPage = "/"): UtmTouch {
  return {
    utm_source: "",
    utm_medium: "",
    utm_campaign: "",
    utm_content: "",
    utm_term: "",
    landing_page: cleanLandingPage(landingPage) || "/",
    first_touch_at: now.toISOString(),
  };
}

function touchFromParts(
  parts: Partial<Record<UtmParamKey | "landing_page" | "first_touch_at", unknown>>,
  now: Date,
  landingPage: string,
): UtmTouch | null {
  const touch: UtmTouch = {
    utm_source: cleanToken(parts.utm_source),
    utm_medium: cleanToken(parts.utm_medium),
    utm_campaign: cleanToken(parts.utm_campaign),
    utm_content: cleanToken(parts.utm_content),
    utm_term: cleanToken(parts.utm_term),
    landing_page: cleanLandingPage(parts.landing_page) || cleanLandingPage(landingPage) || "/",
    first_touch_at: cleanTimestamp(parts.first_touch_at) || now.toISOString(),
  };
  if (!hasUtmParams(touch)) return null;
  return touch;
}

export function utmTouchFromSearch(
  params: URLSearchParams,
  now: Date,
  landingPage: string,
): UtmTouch | null {
  return touchFromParts(
    {
      utm_source: params.get("utm_source"),
      utm_medium: params.get("utm_medium"),
      utm_campaign: params.get("utm_campaign"),
      utm_content: params.get("utm_content"),
      utm_term: params.get("utm_term"),
    },
    now,
    landingPage,
  );
}

export function utmTouchFromUrl(url: string, now: Date): UtmTouch | null {
  try {
    const parsed = new URL(url);
    return utmTouchFromSearch(parsed.searchParams, now, parsed.pathname || "/");
  } catch {
    return null;
  }
}

export function parseUtmTouch(value: unknown, now = new Date()): UtmTouch | null {
  if (!value) return null;
  let raw: unknown = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      raw = JSON.parse(trimmed);
    } catch {
      try {
        raw = JSON.parse(decodeURIComponent(trimmed));
      } catch {
        return null;
      }
    }
  }
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const touch = touchFromParts(record, now, typeof record.landing_page === "string" ? record.landing_page : "/");
  if (!touch) return null;
  if (!utmTouchIsFresh(touch, now)) return null;
  return touch;
}

export function serializeUtmTouch(touch: UtmTouch): string {
  return JSON.stringify({
    utm_source: touch.utm_source,
    utm_medium: touch.utm_medium,
    utm_campaign: touch.utm_campaign,
    utm_content: touch.utm_content,
    utm_term: touch.utm_term,
    landing_page: touch.landing_page,
    first_touch_at: touch.first_touch_at,
  });
}

/** First valid touch wins. A later visit with different UTMs does not overwrite. */
export function resolveUtmTouch(
  existing: UtmTouch | null,
  incoming: UtmTouch | null,
): { touch: UtmTouch | null; setCookie: boolean } {
  if (existing) return { touch: existing, setCookie: false };
  if (!incoming) return { touch: null, setCookie: false };
  return { touch: incoming, setCookie: true };
}

export function utmTouchFromDraftAttribution(
  attribution: Record<string, string> | null | undefined,
  now = new Date(),
): UtmTouch | null {
  if (!attribution) return null;
  return parseUtmTouch(
    {
      utm_source: attribution.utm_source,
      utm_medium: attribution.utm_medium,
      utm_campaign: attribution.utm_campaign,
      utm_content: attribution.utm_content,
      utm_term: attribution.utm_term,
      landing_page: attribution.landing_page,
      first_touch_at: attribution.first_touch_at,
    },
    now,
  );
}

export function attributionFromUtmTouch(touch: UtmTouch | null): Record<string, string> {
  if (!touch) return {};
  const next: Record<string, string> = {};
  for (const key of UTM_PARAM_KEYS) {
    if (touch[key]) next[key] = touch[key];
  }
  if (touch.landing_page) next.landing_page = touch.landing_page;
  if (touch.first_touch_at) next.first_touch_at = touch.first_touch_at;
  return next;
}

/** Cookie first, then a stored draft or form fallback from another browser. */
export function chooseSignupAttribution(
  cookie: UtmTouch | null,
  fallback: UtmTouch | null,
): UtmTouch | null {
  return cookie ?? fallback;
}

export function utmColumns(touch: UtmTouch | null): {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  landingPage: string | null;
  firstTouchAt: Date | null;
} {
  if (!touch) {
    return {
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
      landingPage: null,
      firstTouchAt: null,
    };
  }
  return {
    utmSource: touch.utm_source || null,
    utmMedium: touch.utm_medium || null,
    utmCampaign: touch.utm_campaign || null,
    utmContent: touch.utm_content || null,
    utmTerm: touch.utm_term || null,
    landingPage: touch.landing_page || null,
    firstTouchAt: new Date(touch.first_touch_at),
  };
}

export function readUtmCookieHeader(cookieHeader: string | null | undefined, now = new Date()): UtmTouch | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== UTM_COOKIE) continue;
    return parseUtmTouch(rest.join("="), now);
  }
  return null;
}

export function utmCookieDocumentValue(touch: UtmTouch, secure: boolean): string {
  const encoded = encodeURIComponent(serializeUtmTouch(touch));
  return `${UTM_COOKIE}=${encoded}; Path=/; Max-Age=${UTM_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
