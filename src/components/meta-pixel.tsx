"use client";

import { Suspense, useEffect, useRef } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { metaPixelBootstrap, sanitizePixelParams, type MetaPixelParams } from "@/lib/meta-pixel";

type Fbq = (...args: unknown[]) => void;

function fbq(): Fbq | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as Window & { fbq?: Fbq }).fbq;
  return typeof candidate === "function" ? candidate : null;
}

/** Route changes only. Isolated so `usePathname()` can suspend without blocking prerender. */
function MetaPixelRouteTracker() {
  const pathname = usePathname() || "/";
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fbq()?.("track", "PageView");
  }, [pathname]);

  return null;
}

/** Loads only when the root layout passes a pixel id. Fires PageView on route changes. */
export function MetaPixel({ pixelId }: { pixelId: string }) {
  if (!pixelId) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {metaPixelBootstrap(pixelId)}
      </Script>
      <Suspense fallback={null}>
        <MetaPixelRouteTracker />
      </Suspense>
    </>
  );
}

export function trackMetaEvent(
  kind: "track" | "trackCustom",
  event: string,
  params?: Record<string, unknown>,
) {
  const clean = sanitizePixelParams(params);
  const fire = fbq();
  if (!fire) return;
  if (Object.keys(clean).length) fire(kind, event, clean);
  else fire(kind, event);
}

export function PixelEvent({
  storageKey,
  kind,
  event,
  params,
}: {
  storageKey: string;
  kind: "track" | "trackCustom";
  event: string;
  params?: MetaPixelParams;
}) {
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(storageKey) === "1") return;
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // Fire anyway if storage is blocked.
    }
    trackMetaEvent(kind, event, params);
  }, [storageKey, kind, event, params]);
  return null;
}
