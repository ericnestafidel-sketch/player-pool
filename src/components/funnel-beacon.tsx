"use client";

import { useEffect } from "react";
import { postFunnelBeacon } from "@/lib/funnel-beacon-client";
import type { FunnelAudience, FunnelEventName } from "@/lib/funnel";

/** Records one anonymous start or drop-off. Renders nothing. Remounts do not send again. */
export function FunnelBeacon({
  audience,
  event,
  step = "",
}: {
  audience: FunnelAudience;
  event: Extract<
    FunnelEventName,
    | "start"
    | "draft_start"
    | "dropoff"
    | "coaches_view"
    | "coaches_cta_click"
    | "request_metro_view"
    | "coach_apply_view"
  >;
  step?: string;
}) {
  useEffect(() => {
    postFunnelBeacon(audience, event, step);
  }, [audience, event, step]);
  return null;
}
