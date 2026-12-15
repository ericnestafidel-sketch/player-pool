"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { clarityBootstrap, isClarityMarketingPath } from "@/lib/clarity";

type ClarityWindow = Window & { clarity?: (command: string) => void };

/** Marketing pages only. Masks all text and inputs. Stops if the visitor opens a form page. */
export function ClarityTag({ projectId }: { projectId: string }) {
  const path = usePathname() || "/";
  const allowed = isClarityMarketingPath(path);
  useEffect(() => {
    if (allowed) return;
    const clarity = (window as ClarityWindow).clarity;
    if (typeof clarity === "function") clarity("stop");
  }, [allowed]);
  if (!allowed) return null;
  return (
    <Script id="microsoft-clarity" strategy="afterInteractive">
      {clarityBootstrap(projectId)}
    </Script>
  );
}
