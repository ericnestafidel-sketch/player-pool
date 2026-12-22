"use client";

import { useSyncExternalStore } from "react";
import { readStoredUtmJson } from "@/components/utm-capture";

function emptySubscribe() {
  return () => {};
}

/** Sends the localStorage first-touch copy with a signup form when the cookie is missing. */
export function UtmHiddenFields() {
  const value = useSyncExternalStore(emptySubscribe, readStoredUtmJson, () => "");
  return <input type="hidden" name="pp_utm" value={value} />;
}
