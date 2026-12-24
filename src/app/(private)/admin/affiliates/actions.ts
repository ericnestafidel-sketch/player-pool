"use server";

import { redirect } from "next/navigation";
import { markAffiliateMonthPaid, recordAffiliateAgreement } from "@/lib/affiliate-store";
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

export async function saveAffiliateAgreement(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const source = typeof formData.get("source") === "string" ? String(formData.get("source")) : "";
  const signedBy = typeof formData.get("signedBy") === "string" ? String(formData.get("signedBy")) : "";
  const note = typeof formData.get("note") === "string" ? String(formData.get("note")) : "";
  const result = await recordAffiliateAgreement({ source, signedBy, note });
  redirect(result.ok ? "/admin/affiliates?notice=agreement" : "/admin/affiliates?notice=failed");
}
