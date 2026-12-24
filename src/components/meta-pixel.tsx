"use client";

import { Suspense, useEffect, useRef } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { isMetaPixelMarketingPath, metaPixelBootstrap } from "@/lib/meta-pixel";

type Fbq = (...args: unknown[]) => void;

function fbq(): Fbq | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as Window & { fbq?: Fbq }).fbq;
  return typeof candidate === "function" ? candidate : null;
}

/** Route changes only on allowed marketing paths. */
function MetaPixelRouteTracker() {
  const pathname = usePathname() || "/";
  const first = useRef(true);

  useEffect(() => {
    if (!isMetaPixelMarketingPath(pathname)) return;
    if (first.current) {
      first.current = false;
      return;
    }
    fbq()?.("track", "PageView");
  }, [pathname]);

  return null;
}

/** Loads only when the gate passes a pixel id on a signed-out marketing page. */
export function MetaPixel({ pixelId }: { pixelId: string }) {
  const pathname = usePathname() || "/";
  if (!pixelId || !isMetaPixelMarketingPath(pathname)) return null;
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
  void kind;
  void event;
  void params;
}

export function PixelEvent() {
  return null;
}
