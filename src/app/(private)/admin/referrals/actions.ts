"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminMatchReferral, adminRevokeCredit } from "@/lib/referral";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";

async function requireAdminId(): Promise<string> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  if (viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId))) return viewer.userId;
  redirect("/");
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function revokeReferralCredit(formData: FormData) {
  const adminId = await requireAdminId();
  const result = await adminRevokeCredit(adminId, text(formData, "creditId"), text(formData, "reason"));
  revalidatePath("/admin/referrals");
  redirect(result.ok ? "/admin/referrals?notice=revoked" : "/admin/referrals?notice=revoke-failed");
}

export async function matchReferral(formData: FormData) {
  const adminId = await requireAdminId();
  const result = await adminMatchReferral({
    adminId,
    referredCoachId: text(formData, "referredCoachId"),
    inviteCode: text(formData, "inviteCode"),
    reason: text(formData, "reason"),
  });
  revalidatePath("/admin/referrals");
  revalidatePath("/admin");
  redirect(result.ok ? "/admin/referrals?notice=matched" : "/admin/referrals?notice=match-failed");
}
