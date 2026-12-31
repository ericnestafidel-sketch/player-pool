"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { claimParent } from "@/lib/accounts";
import { setNewsEmails } from "@/lib/announcement-mail";
import { setParentNeedAlerts } from "@/lib/parent-need-alert";
import { playerSignupStatus } from "@/lib/signup-access";
import { getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";
import { deleteParentAccount } from "@/lib/retention";

export async function updateParentNeedAlerts(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role !== "parent") redirect("/parent");
  await setParentNeedAlerts(viewer.userId, formData.get("enabled") === "true");
  revalidatePath("/parent");
}

export async function updateParentNewsEmails(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role !== "parent") redirect("/parent");
  await setNewsEmails(viewer.userId, formData.get("enabled") === "true");
  revalidatePath("/parent");
}

export async function confirmParent() {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if ((await playerSignupStatus()) !== "open") redirect("/sign-up");
  if (viewer.role === "parent" || viewer.role === "admin") redirect("/parent");
  if (viewer.signupIntent === "coach" || viewer.role === "coach") redirect("/coach/apply");
  const result = await claimParent({ ...viewer, signupIntent: "parent" });
  if (!result.ok) redirect("/parent");
  redirect("/parent/player/new");
}

export type DeleteAccountState = { error?: string };

/**
 * Parent self-serve "Delete my account" (M6). Parents only: coaches and admins are refused.
 * Deletes the parent's players and data, then the Clerk login, which signs them out.
 */
export async function deleteMyAccount(
  _previous: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.role !== "parent") {
    return { error: "Only a parent account can be deleted here." };
  }
  if (formData.get("confirm") !== "yes") {
    return { error: "Check the box to confirm you want to delete your account." };
  }
  const result = await deleteParentAccount(viewer.userId);
  if (!result.ok) return { error: result.error };
  console.info("Parent account deleted by the parent", JSON.stringify({ clerkDeleted: result.clerkDeleted }));
  redirect("/?account-deleted=1");
}
