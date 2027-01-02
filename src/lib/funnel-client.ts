import { cookies } from "next/headers";
import {
  FUNNEL_COOKIE,
  FUNNEL_COOKIE_MAX_AGE,
  isFunnelSessionKey,
  type FunnelAudience,
  type FunnelEventName,
} from "@/lib/funnel";
import { recordFunnelEvent } from "@/lib/funnel-store";

export const CLIENT_FUNNEL_EVENTS = [
  "start",
  "draft_start",
  "screen1_complete",
  "preview_view",
  "account_start",
  "dropoff",
  "coaches_view",
  "coaches_cta_click",
  "request_metro_view",
  "coach_apply_view",
  "board_sticky_cta_click",
] as const;

export type ClientFunnelEvent = (typeof CLIENT_FUNNEL_EVENTS)[number];

export function isClientFunnelEvent(value: string): value is ClientFunnelEvent {
  return (CLIENT_FUNNEL_EVENTS as readonly string[]).includes(value);
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: FUNNEL_COOKIE_MAX_AGE,
  };
}

/** Read the anonymous funnel cookie, or create one on this response. */
export async function ensureFunnelSessionKey(): Promise<string | null> {
  try {
    const store = await cookies();
    const existing = store.get(FUNNEL_COOKIE)?.value;
    if (isFunnelSessionKey(existing)) return existing;
    const created = crypto.randomUUID();
    store.set(FUNNEL_COOKIE, created, cookieOptions());
    return created;
  } catch {
    return null;
  }
}

/**
 * Record a browser funnel step. Creates the session cookie when the first
 * beacon arrives before proxy Set-Cookie is visible, so the insert is not dropped.
 */
export async function recordClientFunnelStep(
  audience: FunnelAudience,
  event: string,
  step = "",
): Promise<void> {
  if (audience !== "parent" && audience !== "coach") return;
  if (!isClientFunnelEvent(event)) return;
  const sessionKey = await ensureFunnelSessionKey();
  if (!sessionKey) return;
  await recordFunnelEvent({
    audience,
    event: event as FunnelEventName,
    step,
    sessionKey,
  });
}
