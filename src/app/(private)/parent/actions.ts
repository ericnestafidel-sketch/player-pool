"use server";

import { redirect } from "next/navigation";
import { claimParent } from "@/lib/accounts";
import { playerSignupStatus } from "@/lib/signup-access";
import { getRequestViewer } from "@/lib/viewer";
import { deleteParentAccount } from "@/lib/retention";

export async function confirmParent() {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if ((await playerSignupStatus()) !== "open") redirect("/sign-up");
  if (viewer.role === "parent" || viewer.role === "admin") redirect("/parent");
  if (viewer.signupIntent === "coach" || viewer.role === "coach") redirect("/coach/signup");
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
