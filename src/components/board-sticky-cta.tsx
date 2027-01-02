"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { postFunnelBeacon } from "@/lib/funnel-beacon-client";
import { BOARD_STICKY_DISMISS_KEY, boardStickySignupHref } from "@/lib/board-sticky";

const listeners = new Set<() => void>();
let memoryDismissed = false;

function emitDismissChange() {
  for (const listener of listeners) listener();
}

function subscribeDismiss(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readDismissed(): boolean {
  if (memoryDismissed) return true;
  try {
    return window.sessionStorage.getItem(BOARD_STICKY_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDismissed() {
  memoryDismissed = true;
  try {
    window.sessionStorage.setItem(BOARD_STICKY_DISMISS_KEY, "1");
  } catch {
    // Private mode can block storage. The in-memory flag still hides the bar.
  }
  emitDismissChange();
}

function stickyVisibleSnapshot() {
  return !readDismissed();
}

function stickyVisibleServerSnapshot() {
  return true;
}

/** Sticky parent CTA on /board. Hidden after dismiss for this tab session. */
export function BoardStickyCta() {
  const visible = useSyncExternalStore(subscribeDismiss, stickyVisibleSnapshot, stickyVisibleServerSnapshot);

  useEffect(() => {
    document.body.classList.toggle("has-board-sticky", visible);
    return () => document.body.classList.remove("has-board-sticky");
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="board-sticky-cta" role="region" aria-label="List your player">
      <p className="board-sticky-copy">Parents list by Player #. No name, town, email, or phone on the card.</p>
      <Link
        className="btn gold board-sticky-link"
        href={boardStickySignupHref()}
        onClick={() => {
          postFunnelBeacon("parent", "board_sticky_cta_click");
        }}
      >
        List your player
      </Link>
      <button type="button" className="board-sticky-dismiss" onClick={writeDismissed}>
        Dismiss
      </button>
    </div>
  );
}
