"use server";

import { redirect } from "next/navigation";
import { runNeedFillChecks } from "@/lib/need-fill-check";
import { runReplyNudges } from "@/lib/contact-reply";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export async function runMarketplaceJobsNow() {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  await runNeedFillChecks();
  await runReplyNudges();
  redirect("/admin/contacts?ran=1");
}
