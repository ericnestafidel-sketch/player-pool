"use client";

import { usePathname } from "next/navigation";
import { safeMetroReturnPath } from "@/lib/metro-request";

/** Sends the current path so a waitlist submit can return to the same page. */
export function MetroReturnPath() {
  const pathname = usePathname() || "/request-metro";
  return <input type="hidden" name="returnTo" value={safeMetroReturnPath(pathname)} />;
}
