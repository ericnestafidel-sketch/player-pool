import { createHmac, timingSafeEqual } from "node:crypto";
import { emailDeliveryEvents } from "@/db/schema";
import { getDb } from "@/db";
import {
  normalizeEmailAddress,
  suppressEmailAddress,
  type SuppressionReason,
} from "@/lib/email-suppression";

/** Svix rejects timestamps older than five minutes. */
export const RESEND_WEBHOOK_TOLERANCE_SEC = 5 * 60;

export const RESEND_LOGGED_EVENT_TYPES = [
  "email.bounced",
  "email.complained",
  "email.failed",
  "email.delivery_delayed",
] as const;

export type ResendLoggedEventType = (typeof RESEND_LOGGED_EVENT_TYPES)[number];

export type ResendWebhookHeaders = {
  id: string;
  timestamp: string;
  signature: string;
};

export type VerifiedResendWebhook =
  | { ok: true }
  | { ok: false; reason: "missing_secret" | "missing_signature" | "invalid" | "stale" };

function decodeSecret(secret: string): Buffer | null {
  const trimmed = secret.trim();
  if (!trimmed) return null;
  const raw = trimmed.startsWith("whsec_") ? trimmed.slice("whsec_".length) : trimmed;
  try {
    const decoded = Buffer.from(raw, "base64");
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function resendWebhookSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = env["RESEND_WEBHOOK_SECRET"]?.trim() ?? "";
  return secret.length > 0 ? secret : null;
}

export function readResendWebhookHeaders(headers: Headers): ResendWebhookHeaders | null {
  const id = headers.get("svix-id")?.trim() ?? "";
  const timestamp = headers.get("svix-timestamp")?.trim() ?? "";
  const signature = headers.get("svix-signature")?.trim() ?? "";
  if (!id || !timestamp || !signature) return null;
  return { id, timestamp, signature };
}

function signedContent(id: string, timestamp: string, body: string): string {
  return `${id}.${timestamp}.${body}`;
}

function expectedSignatures(secret: string, id: string, timestamp: string, body: string): string[] {
  const key = decodeSecret(secret);
  if (!key) return [];
  const digest = createHmac("sha256", key).update(signedContent(id, timestamp, body)).digest("base64");
  return [`v1,${digest}`];
}

function signatureMatches(given: string, expected: string[]): boolean {
  const parts = given.split(/\s+/).filter(Boolean);
  for (const part of parts) {
    for (const candidate of expected) {
      if (safeEqual(part, candidate)) return true;
    }
  }
  return false;
}

/** Verify Svix headers. Fail closed when the secret or signature is missing. */
export function verifyResendWebhook(input: {
  body: string;
  headers: Headers;
  secret?: string | null;
  now?: Date;
}): VerifiedResendWebhook {
  const secret = input.secret === undefined ? resendWebhookSecret() : input.secret;
  if (!secret) return { ok: false, reason: "missing_secret" };
  const parsed = readResendWebhookHeaders(input.headers);
  if (!parsed) return { ok: false, reason: "missing_signature" };
  const timestamp = Number(parsed.timestamp);
  if (!Number.isFinite(timestamp)) return { ok: false, reason: "invalid" };
  const nowSec = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (Math.abs(nowSec - timestamp) > RESEND_WEBHOOK_TOLERANCE_SEC) {
    return { ok: false, reason: "stale" };
  }
  const expected = expectedSignatures(secret, parsed.id, parsed.timestamp, input.body);
  if (expected.length === 0 || !signatureMatches(parsed.signature, expected)) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true };
}

export function signResendWebhook(input: {
  secret: string;
  id: string;
  timestamp: string;
  body: string;
}): string {
  return expectedSignatures(input.secret, input.id, input.timestamp, input.body)[0] ?? "";
}

function isLoggedEventType(value: string): value is ResendLoggedEventType {
  return (RESEND_LOGGED_EVENT_TYPES as readonly string[]).includes(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function recipientsFrom(data: Record<string, unknown> | null): string[] {
  if (!data) return [];
  const raw = data["to"];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return list
    .filter((item): item is string => typeof item === "string")
    .map(normalizeEmailAddress)
    .filter(Boolean);
}

function bounceTypeFrom(data: Record<string, unknown> | null): string | null {
  const bounce = asRecord(data?.["bounce"] ?? null);
  const type = bounce && typeof bounce["type"] === "string" ? bounce["type"].trim() : "";
  return type || null;
}

/** Hard bounce: Permanent, or a bounce with no type. Transient stays logged and is not suppressed. */
export function bounceShouldSuppress(bounceType: string | null): boolean {
  if (!bounceType) return true;
  return bounceType.toLowerCase() !== "transient";
}

export type ParsedResendEvent = {
  type: string;
  emailId: string | null;
  recipients: string[];
  bounceType: string | null;
  logged: boolean;
  suppressReason: SuppressionReason | null;
};

export function parseResendEvent(payload: unknown): ParsedResendEvent | null {
  const root = asRecord(payload);
  if (!root || typeof root["type"] !== "string") return null;
  const data = asRecord(root["data"]);
  const type = root["type"];
  const emailId = data && typeof data["email_id"] === "string" ? data["email_id"] : null;
  const bounceType = type === "email.bounced" ? bounceTypeFrom(data) : null;
  let suppressReason: SuppressionReason | null = null;
  if (type === "email.complained") suppressReason = "complained";
  if (type === "email.bounced" && bounceShouldSuppress(bounceType)) suppressReason = "bounced";
  return {
    type,
    emailId,
    recipients: recipientsFrom(data),
    bounceType,
    logged: isLoggedEventType(type),
    suppressReason,
  };
}

export type ResendEventStore = {
  insertEvent(row: {
    eventId: string;
    emailId: string | null;
    eventType: string;
    recipient: string;
    bounceType: string | null;
  }): Promise<"inserted" | "duplicate">;
  suppress(email: string, reason: SuppressionReason, eventId: string): Promise<void>;
};

export function memoryResendEventStore(): ResendEventStore & {
  events: Array<{
    eventId: string;
    emailId: string | null;
    eventType: string;
    recipient: string;
    bounceType: string | null;
  }>;
  suppressed: Map<string, SuppressionReason>;
} {
  const events: Array<{
    eventId: string;
    emailId: string | null;
    eventType: string;
    recipient: string;
    bounceType: string | null;
  }> = [];
  const suppressed = new Map<string, SuppressionReason>();
  return {
    events,
    suppressed,
    async insertEvent(row) {
      if (events.some((event) => event.eventId === row.eventId)) return "duplicate";
      events.push(row);
      return "inserted";
    },
    async suppress(email, reason) {
      suppressed.set(normalizeEmailAddress(email), reason);
    },
  };
}

async function dbInsertEvent(row: {
  eventId: string;
  emailId: string | null;
  eventType: string;
  recipient: string;
  bounceType: string | null;
}): Promise<"inserted" | "duplicate"> {
  const db = getDb();
  if (!db) throw new Error("no-db");
  const inserted = await db
    .insert(emailDeliveryEvents)
    .values(row)
    .onConflictDoNothing({ target: emailDeliveryEvents.eventId })
    .returning({ id: emailDeliveryEvents.id });
  return inserted.length > 0 ? "inserted" : "duplicate";
}

export const dbResendEventStore: ResendEventStore = {
  insertEvent: dbInsertEvent,
  async suppress(email, reason, eventId) {
    await suppressEmailAddress({ email, reason, eventId });
  },
};

/**
 * Log a bounce, complaint, or delivery failure once per Svix event id.
 * Hard bounces and complaints also suppress the address.
 */
export async function recordResendWebhookEvent(input: {
  eventId: string;
  payload: unknown;
  store?: ResendEventStore;
}): Promise<{ logged: number; suppressed: number; duplicate: boolean }> {
  const parsed = parseResendEvent(input.payload);
  if (!parsed || !parsed.logged) return { logged: 0, suppressed: 0, duplicate: false };
  const store = input.store ?? dbResendEventStore;
  const recipients = parsed.recipients.length > 0 ? parsed.recipients : [""];
  let logged = 0;
  let suppressed = 0;
  let duplicate = false;
  for (const [index, recipient] of recipients.entries()) {
    const eventId = recipients.length === 1 ? input.eventId : `${input.eventId}:${index}`;
    const result = await store.insertEvent({
      eventId,
      emailId: parsed.emailId,
      eventType: parsed.type,
      recipient,
      bounceType: parsed.bounceType,
    });
    if (result === "duplicate") {
      duplicate = true;
      continue;
    }
    logged += 1;
    if (parsed.suppressReason && recipient) {
      await store.suppress(recipient, parsed.suppressReason, input.eventId);
      suppressed += 1;
    }
  }
  return { logged, suppressed, duplicate };
}
