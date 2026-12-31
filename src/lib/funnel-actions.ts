"use server";

import { recordFunnelEvent } from "@/lib/funnel-store";
import type { FunnelAudience } from "@/lib/funnel";
import { getRequestViewer } from "@/lib/viewer";

const CLIENT_EVENTS = [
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
] as const;

/** Browser beacon for early parent steps and drop-off. Account and publish stay on the server. */
export async function markFunnelStep(audience: FunnelAudience, event: string, step = ""): Promise<void> {
  if (audience !== "parent" && audience !== "coach") return;
  if (!CLIENT_EVENTS.includes(event as (typeof CLIENT_EVENTS)[number])) return;
  let userId: string | null = null;
  try {
    userId = (await getRequestViewer())?.userId ?? null;
  } catch {
    userId = null;
  }
  await recordFunnelEvent({
    audience,
    event: event as (typeof CLIENT_EVENTS)[number],
    step,
    userId,
  });
}
