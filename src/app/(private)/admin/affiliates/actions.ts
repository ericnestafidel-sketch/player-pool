"use server";

import { redirect } from "next/navigation";
import { markAffiliateMonthPaid } from "@/lib/affiliate-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export async function markPayoutPaid(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const source = typeof formData.get("source") === "string" ? formData.get("source") : "";
  const month = typeof formData.get("month") === "string" ? formData.get("month") : "";
  if (typeof source !== "string" || typeof month !== "string") redirect("/admin/affiliates?notice=failed");
  const result = await markAffiliateMonthPaid(source, month);
  redirect(result.ok ? `/admin/affiliates?notice=paid&count=${result.count}` : "/admin/affiliates?notice=failed");
}
