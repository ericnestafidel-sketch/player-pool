"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { saveSignupDraft } from "@/lib/draft-store";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { parentDraftPayload, rescueOptInChecked } from "@/lib/signup-draft";

export async function savePlace(formData: FormData): Promise<void> {
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const emailValue = formData.get("email");
  const saved = await saveSignupDraft({
    audience: "parent",
    userId: null,
    email: typeof emailValue === "string" ? emailValue : null,
    step: "account",
    payload: parentDraftPayload({}),
    rescueOptIn: rescueOptInChecked(formData),
    ip,
  });
  await recordFunnelEvent({ audience: "parent", event: "dropoff", step: "account" });
  const notice = saved.ok ? (saved.emailed ? "emailed" : "saved") : "error";
  redirect(`/sign-up?notice=${notice}`);
}
