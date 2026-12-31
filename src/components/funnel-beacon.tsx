"use client";

import { useEffect } from "react";
import { markFunnelStep } from "@/lib/funnel-actions";
import type { FunnelAudience, FunnelEventName } from "@/lib/funnel";

/** Records one anonymous start or drop-off. Renders nothing. */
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
    void markFunnelStep(audience, event, step);
  }, [audience, event, step]);
  return null;
}
