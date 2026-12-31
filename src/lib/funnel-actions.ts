"use server";

import { ensureFunnelSessionKey, isClientFunnelEvent, recordClientFunnelStep } from "@/lib/funnel-client";
import type { FunnelAudience, FunnelEventName } from "@/lib/funnel";
import { getRequestViewer } from "@/lib/viewer";
import { recordFunnelEvent } from "@/lib/funnel-store";

/** Browser beacon for early parent steps and drop-off. Account and publish stay on the server. */
export async function markFunnelStep(audience: FunnelAudience, event: string, step = ""): Promise<void> {
  if (audience !== "parent" && audience !== "coach") return;
  if (!isClientFunnelEvent(event)) return;
  let userId: string | null = null;
  try {
    userId = (await getRequestViewer())?.userId ?? null;
  } catch {
    userId = null;
  }
  if (!userId) {
    await recordClientFunnelStep(audience, event, step);
    return;
  }
  const sessionKey = await ensureFunnelSessionKey();
  await recordFunnelEvent({
    audience,
    event: event as FunnelEventName,
    step,
    userId,
    sessionKey,
  });
}
