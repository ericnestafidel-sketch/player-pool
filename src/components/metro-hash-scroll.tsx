"use client";

import { useEffect } from "react";
import { METRO_REQUEST_ANCHOR } from "@/lib/metro-request";

/** After streamed board content arrives, honor /board#request-metro and /request-metro#request-metro. */
export function MetroHashScroll() {
  useEffect(() => {
    if (window.location.hash !== `#${METRO_REQUEST_ANCHOR}`) return;
    let tries = 0;
    let frame = 0;
    let timer = 0;
    const tick = () => {
      const node = document.getElementById(METRO_REQUEST_ANCHOR);
      if (node) {
        node.scrollIntoView({ block: "start" });
        timer = window.setTimeout(() => {
          document.getElementById(METRO_REQUEST_ANCHOR)?.scrollIntoView({ block: "start" });
        }, 80);
        return;
      }
      tries += 1;
      if (tries < 45) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);
  return null;
}
