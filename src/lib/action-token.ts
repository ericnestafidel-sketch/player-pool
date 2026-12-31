import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * HMAC-signed, time-limited, single-purpose tokens for emailed Need and contact actions.
 * A token cannot be forged without the server secret, and a token for one purpose
 * cannot be reused for another. GET of a link never applies the action.
 */

export const ACTION_TOKEN_MIN_SECRET = 16;

export const ACTION_PURPOSES = [
  "need-filled",
  "need-open",
  "need-undo",
  "need-one-spot",
  "need-all-spots",
  "contact-decline",
  "search-alert-unsubscribe",
  "news-unsubscribe",
  "draft-resume",
  "draft-delete",
] as const;

export type ActionPurpose = (typeof ACTION_PURPOSES)[number];

export type ActionTokenPayload = {
  purpose: ActionPurpose;
  /** Need id or contact-request id. */
  subjectId: string;
  /** Coach id or recipient user id the token is tied to. */
  actorId: string;
  /** Fill-check row id, or the contact-request id for a decline. */
  recordId: string;
  exp: number;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTOR_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function actionTokenSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const dedicated = env["ACTION_TOKEN_SECRET"]?.trim() ?? "";
  if (dedicated.length >= ACTION_TOKEN_MIN_SECRET) return dedicated;
  const cron = env["CRON_SECRET"]?.trim() ?? "";
  if (cron.length >= ACTION_TOKEN_MIN_SECRET) return cron;
  return null;
}

export function isActionPurpose(value: string): value is ActionPurpose {
  return (ACTION_PURPOSES as readonly string[]).includes(value);
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string | null {
  try {
    return Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function validPayload(payload: ActionTokenPayload): boolean {
  if (!isActionPurpose(payload.purpose)) return false;
  if (!UUID_RE.test(payload.subjectId) || !UUID_RE.test(payload.recordId)) return false;
  if (!ACTOR_RE.test(payload.actorId)) return false;
  if (!Number.isInteger(payload.exp) || payload.exp <= 0) return false;
  return true;
}

/** Build a signed token. Returns null when the secret is missing or the payload is invalid. */
export function signActionToken(
  payload: ActionTokenPayload,
  secret = actionTokenSecret(),
): string | null {
  if (!secret || !validPayload(payload)) return null;
  const body = encode(
    JSON.stringify({
      p: payload.purpose,
      s: payload.subjectId,
      a: payload.actorId,
      r: payload.recordId,
      e: payload.exp,
    }),
  );
  return `${body}.${sign(secret, body)}`;
}

export type VerifiedActionToken =
  | { ok: true; payload: ActionTokenPayload }
  | { ok: false; reason: "invalid" | "expired" | "purpose" };

/** Verify signature, expiry, and optional expected purpose. Never throws. */
export function verifyActionToken(
  token: string,
  options: { purpose?: ActionPurpose; now?: Date; secret?: string | null } = {},
): VerifiedActionToken {
  const secret = options.secret === undefined ? actionTokenSecret() : options.secret;
  if (!secret) return { ok: false, reason: "invalid" };
  const trimmed = token.trim();
  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0 || dot === trimmed.length - 1) return { ok: false, reason: "invalid" };
  const body = trimmed.slice(0, dot);
  const given = trimmed.slice(dot + 1);
  const expected = sign(secret, body);
  if (!safeEqual(given, expected)) return { ok: false, reason: "invalid" };
  const json = decode(body);
  if (!json) return { ok: false, reason: "invalid" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "invalid" };
  }
  const row = parsed as Record<string, unknown>;
  const payload: ActionTokenPayload = {
    purpose: typeof row.p === "string" && isActionPurpose(row.p) ? row.p : ("need-filled" as ActionPurpose),
    subjectId: typeof row.s === "string" ? row.s : "",
    actorId: typeof row.a === "string" ? row.a : "",
    recordId: typeof row.r === "string" ? row.r : "",
    exp: typeof row.e === "number" ? row.e : 0,
  };
  if (typeof row.p !== "string" || !isActionPurpose(row.p) || !validPayload(payload)) {
    return { ok: false, reason: "invalid" };
  }
  if (options.purpose && payload.purpose !== options.purpose) {
    return { ok: false, reason: "purpose" };
  }
  const now = options.now ?? new Date();
  if (payload.exp * 1000 <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}

export function actionExpiry(now: Date, days: number): number {
  return Math.floor((now.getTime() + days * 24 * 60 * 60 * 1000) / 1000);
}
