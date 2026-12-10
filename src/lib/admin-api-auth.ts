import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Bearer-token check for the admin API (/api/admin/*), used by the site admin from the box.
 * The token lives in the ADMIN_API_TOKEN env var. Fails closed when it is unset or shorter than 32 characters.
 * Both sides are hashed before timingSafeEqual so the comparison time does not depend on token length.
 */
export const ADMIN_API_TOKEN_MIN_LENGTH = 32;

export function adminApiAuthorized(request: Request, expected = process.env["ADMIN_API_TOKEN"]): boolean {
  const secret = expected?.trim() ?? "";
  if (secret.length < ADMIN_API_TOKEN_MIN_LENGTH) return false;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return false;
  const given = createHash("sha256").update(match[1]).digest();
  const want = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, want);
}

export function unauthorized(): Response {
  return Response.json(
    { ok: false, error: "Unauthorized" },
    { status: 401, headers: { "Cache-Control": "no-store", "WWW-Authenticate": "Bearer" } },
  );
}
