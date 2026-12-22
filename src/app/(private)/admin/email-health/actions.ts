"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearEmailSuppression } from "@/lib/email-suppression";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export async function clearSuppressionAction(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  await clearEmailSuppression(email, viewer.userId);
  revalidatePath("/admin/email-health");
}
