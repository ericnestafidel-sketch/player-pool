"use client";

import Link from "next/link";
import { postFunnelBeacon } from "@/lib/funnel-beacon-client";
import { COACH_APPLY_PATH } from "@/lib/coach-apply-path";

export function CoachesSignupCtas({ repeat = false }: { repeat?: boolean }) {
  return (
    <p className={repeat ? "coaches-hero-ctas coaches-hero-ctas-repeat" : "coaches-hero-ctas"}>
      <Link
        className="btn gold"
        href={COACH_APPLY_PATH}
        onClick={() => {
          postFunnelBeacon("coach", "coaches_cta_click");
        }}
      >
        Create free coach account
      </Link>{" "}
      <Link className="btn navy" href="/board">
        View the board
      </Link>
    </p>
  );
}
