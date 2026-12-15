"use server";

import { redirect } from "next/navigation";
import { sendDueRescueEmails } from "@/lib/draft-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

/** Manual send. There is no scheduled funnel or rescue job. */
export async function sendRescueEmails() {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const result = await sendDueRescueEmails();
  redirect(`/admin/funnel?notice=rescue&sent=${result.sent}&skipped=${result.skipped}`);
}
