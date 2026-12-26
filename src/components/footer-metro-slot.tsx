"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const HIDDEN_ON = new Set(["/board", "/coaches", "/request-metro"]);

/** Board, coaches, and the dedicated page already show the capture, so the footer stays a link there. */
export function FooterMetroSlot({ children }: { children: ReactNode }) {
  const path = (usePathname() || "/").replace(/\/+$/, "") || "/";
  if (HIDDEN_ON.has(path)) return null;
  return children;
}
