"use server";

import { revalidatePath } from "next/cache";
import { assignCreditByEmail, assignCreditByGiftLink, recordInviteCopy } from "@/lib/referral";
import { getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";
import { redirect } from "next/navigation";

async function approvedCoachId(): Promise<string> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role !== "coach" || viewer.coachStatus !== "approved") redirect("/access-denied");
  return viewer.userId;
}

export async function recordInviteCopyAction(kind: "link" | "message"): Promise<void> {
  const coachId = await approvedCoachId();
  if (kind !== "link" && kind !== "message") return;
  await recordInviteCopy(coachId, kind);
}

export async function assignCreditEmailAction(formData: FormData): Promise<void> {
  const coachId = await approvedCoachId();
  const creditId = formData.get("creditId");
  const email = formData.get("email");
  if (typeof creditId !== "string" || typeof email !== "string") return;
  await assignCreditByEmail(coachId, creditId.trim(), email);
  revalidatePath("/coach/search");
}

export async function createGiftLinkAction(
  creditId: string,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const coachId = await approvedCoachId();
  if (!creditId) return { ok: false, error: "That credit is not available." };
  const result = await assignCreditByGiftLink(coachId, creditId);
  revalidatePath("/coach/search");
  return result;
}
