"use client";

import { useState } from "react";

/** Horizontal marquee. Pauses on hover, tap, and keyboard focus. Reduced motion is handled in CSS. */
export function NeedsTickerBar({ text }: { text: string }) {
  const [paused, setPaused] = useState(false);
  return (
    <div
      className={paused ? "needs-ticker is-paused" : "needs-ticker"}
      role="region"
      aria-label="Open coach needs"
      tabIndex={0}
      onClick={() => setPaused((value) => !value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setPaused((value) => !value);
        }
      }}
    >
      <div className="needs-ticker-track">
        <p className="needs-ticker-copy">{text}</p>
        <p className="needs-ticker-copy" aria-hidden="true">
          {text}
        </p>
      </div>
    </div>
  );
}
