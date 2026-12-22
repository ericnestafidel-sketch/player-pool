"use client";

import { useEffect } from "react";
import {
  UTM_COOKIE,
  UTM_STORAGE_KEY,
  parseUtmTouch,
  readUtmCookieHeader,
  resolveUtmTouch,
  serializeUtmTouch,
  utmCookieDocumentValue,
  utmTouchFromSearch,
} from "@/lib/utm";

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(UTM_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStorage(value: string) {
  try {
    window.localStorage.setItem(UTM_STORAGE_KEY, value);
  } catch {
    // Private mode can block storage. The cookie still holds first touch.
  }
}

/** Sitewide first-touch capture. Cookie and localStorage stay in sync. */
export function UtmCapture() {
  useEffect(() => {
    const now = new Date();
    const fromCookie = readUtmCookieHeader(document.cookie, now);
    const fromStorage = parseUtmTouch(readStorage(), now);
    const existing = fromCookie ?? fromStorage;
    const incoming = utmTouchFromSearch(
      new URLSearchParams(window.location.search),
      now,
      window.location.pathname || "/",
    );
    const next = resolveUtmTouch(existing, incoming);
    if (!next.touch) return;
    const serialized = serializeUtmTouch(next.touch);
    writeStorage(serialized);
    if (!fromCookie) {
      document.cookie = utmCookieDocumentValue(next.touch, window.location.protocol === "https:");
    }
  }, []);
  return null;
}

export function readStoredUtmJson(): string {
  if (typeof window === "undefined") return "";
  const now = new Date();
  const touch = parseUtmTouch(readStorage(), now) ?? readUtmCookieHeader(document.cookie, now);
  return touch ? serializeUtmTouch(touch) : "";
}

export { UTM_COOKIE };
