"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { submitCoachApplication, type FieldErrors } from "@/lib/accounts";
import { saveSignupDraft } from "@/lib/draft-store";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { coachDraftFromForm, rescueOptInChecked, type CoachDraftPayload } from "@/lib/signup-draft";
import { getRequestViewer } from "@/lib/viewer";

export type CoachApplyState = {
  error?: string;
  fieldErrors: FieldErrors;
  values?: CoachDraftPayload;
};

export async function submitCoachApplicationForm(
  _previous: CoachApplyState,
  formData: FormData,
): Promise<CoachApplyState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/coach/apply");
  const result = await submitCoachApplication(viewer, formData);
  if (result.ok) redirect("/coach/pending");
  return {
    error: result.error,
    fieldErrors: result.fieldErrors,
    values: coachDraftFromForm(formData),
  };
}

export async function saveCoachDraft(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/coach/apply");
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const saved = await saveSignupDraft({
    audience: "coach",
    userId: viewer.userId,
    email: null,
    step: "application",
    payload: coachDraftFromForm(formData),
    rescueOptIn: rescueOptInChecked(formData),
    ip,
  });
  await recordFunnelEvent({
    audience: "coach",
    event: "dropoff",
    step: "application",
    userId: viewer.userId,
  });
  const notice = saved.ok ? (saved.emailed ? "emailed" : "saved") : "error";
  redirect(`/coach/apply?draft=${saved.ok ? saved.token : ""}&notice=${notice}`);
}
