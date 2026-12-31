"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  metroAlreadyOpenHref,
  metroIsAlreadyOpen,
  metroStateFromKey,
  metroStatusQuery,
  metroSubmitFunnelStep,
  normalizeMetroRequest,
  safeMetroReturnPath,
  METRO_REQUEST_ANCHOR,
} from "@/lib/metro-request";
import { saveMetroRequest } from "@/lib/metro-request-store";
import { sendMetroConfirmation } from "@/lib/metro-mail";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { getDb } from "@/db";
import {
  consumeRateLimits,
  hashKeyPart,
  METRO_GLOBAL_DAILY,
  METRO_GLOBAL_HOURLY,
  METRO_PER_IP_DAILY,
  METRO_PER_IP_HOURLY,
} from "@/lib/rate-limit";
import { fallbackUtmTouch, readUtmCookie } from "@/lib/utm-store";
import { chooseSignupAttribution } from "@/lib/utm";

const HONEYPOT_FIELD = "website";

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function clientIp(): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || store.get("x-real-ip")?.trim() || "unknown";
}

function redirectWithStatus(path: string, status: "sent" | "invalid" | "limited" | "error"): never {
  redirect(`${path}?${metroStatusQuery(status)}#${METRO_REQUEST_ANCHOR}`);
}

async function recordMetroSubmit(state: string, inState: boolean, role: "coach" | "parent") {
  await recordFunnelEvent({
    audience: role,
    event: "request_metro_submit",
    step: metroSubmitFunnelStep({ state, inState, role }),
  });
}

export async function submitMetroRequest(formData: FormData) {
  const returnTo = safeMetroReturnPath(text(formData.get("returnTo")));
  if (text(formData.get(HONEYPOT_FIELD))) redirectWithStatus(returnTo, "sent");

  const normalized = normalizeMetroRequest({
    email: text(formData.get("email")),
    metro: text(formData.get("metro")),
    role: text(formData.get("role")),
  });
  if (!normalized) redirectWithStatus(returnTo, "invalid");
  if (!getDb()) redirectWithStatus(returnTo, "error");

  const ip = hashKeyPart(await clientIp());
  const allowed = await consumeRateLimits([
    { key: `metro:ip:hour:${ip}`, ...METRO_PER_IP_HOURLY },
    { key: `metro:ip:day:${ip}`, ...METRO_PER_IP_DAILY },
    { key: "metro:global:hour", ...METRO_GLOBAL_HOURLY },
    { key: "metro:global:day", ...METRO_GLOBAL_DAILY },
  ]);
  if (!allowed) redirectWithStatus(returnTo, "limited");

  const state = metroStateFromKey(normalized.metroKey);
  const inState = metroIsAlreadyOpen(state);
  await recordMetroSubmit(state, inState, normalized.role);
  if (inState) redirect(metroAlreadyOpenHref(normalized.role, state));

  const formUtm = text(formData.get("pp_utm"));
  const touch = chooseSignupAttribution(await readUtmCookie(), fallbackUtmTouch({ formValue: formUtm || null }));
  const saved = await saveMetroRequest(normalized, touch);
  if (saved === "saved") {
    try {
      await sendMetroConfirmation(normalized.email, normalized.metro);
    } catch (error) {
      console.error("Could not send the metro waitlist confirmation", error instanceof Error ? error.name : "");
    }
  }
  redirectWithStatus(returnTo, saved === "unavailable" || saved === "already_open" ? "error" : "sent");
}
