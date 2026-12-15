/** One-tap Need extend link: /board/{id}/extend/YYYY-MM-DD. No query string. */
const EXTEND_PATH =
  /^\/board\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/extend\/\d{4}-\d{2}-\d{2}$/i;

export function coachExtendPath(value: string): string | null {
  const path = value.replace(/\/+$/, "") || "/";
  return EXTEND_PATH.test(path) ? path : null;
}

/** Paths a sign-up or sign-in CTA may send someone to. Anything else is dropped. */
const ALLOWED = new Set([
  "/admin",
  "/parent",
  "/parent/player/new",
  "/parent/inbox",
  "/coach/search",
  "/board",
]);

export function safeRedirectPath(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  let decoded = raw.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return null;
  }
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return null;
  if (decoded.includes("\\") || decoded.includes("://") || decoded.includes("?") || decoded.includes("#")) {
    return null;
  }
  const path = decoded.replace(/\/+$/, "") || "/";
  const extend = coachExtendPath(path);
  if (extend) return extend;
  if (/^\/resume\/[A-Za-z0-9_-]{20,}$/.test(path)) return path;
  return ALLOWED.has(path) ? path : null;
}

export function withRedirect(path: string, destination: string): string {
  const safe = safeRedirectPath(destination);
  if (!safe) return path;
  const joiner = path.includes("?") ? "&" : "?";
  return `${path}${joiner}redirect_url=${encodeURIComponent(safe)}`;
}
