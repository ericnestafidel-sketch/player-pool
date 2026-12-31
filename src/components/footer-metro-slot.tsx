"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const HIDDEN_ON = new Set(["/board", "/coaches", "/request-metro"]);

/** Board and the dedicated page already show the capture. /coaches keeps the footer link only. */
export function FooterMetroSlot({ children }: { children: ReactNode }) {
  const path = (usePathname() || "/").replace(/\/+$/, "") || "/";
  if (HIDDEN_ON.has(path)) return null;
  return children;
}
