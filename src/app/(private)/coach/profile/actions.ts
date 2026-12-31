"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { updateCoachTeamCard, type FieldErrors } from "@/lib/accounts";
import { setNewsEmails } from "@/lib/announcement-mail";
import { setNewPlayerAlerts } from "@/lib/new-player-alert";
import { getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";

export type CoachProfileState = {
  error?: string;
  ok?: boolean;
  fieldErrors: FieldErrors;
};

export async function updateCoachProfile(
  _previous: CoachProfileState,
  formData: FormData,
): Promise<CoachProfileState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const result = await updateCoachTeamCard(viewer, formData);
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  revalidatePath("/coach/profile");
  revalidatePath("/parent/inbox");
  return { ok: true, fieldErrors: {} };
}

export async function updateNewPlayerAlerts(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role !== "coach") redirect("/coach/apply");
  await setNewPlayerAlerts(viewer.userId, formData.get("enabled") === "true");
  revalidatePath("/coach/profile");
}

export async function updateCoachNewsEmails(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role !== "coach") redirect("/coach/apply");
  await setNewsEmails(viewer.userId, formData.get("enabled") === "true");
  revalidatePath("/coach/profile");
}
