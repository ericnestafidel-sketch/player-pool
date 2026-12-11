"use server";

import { currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redeemReferralCredit } from "@/lib/referral";
import { refundListing } from "@/lib/stripe-billing";
import { requireParentActor } from "@/lib/parent-actor";

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function parentId(): Promise<string> {
  return requireParentActor();
}

export async function startCheckout(_formData?: FormData) {
  redirect("/parent/checkout");
}

export async function redeemSeasonCredit(formData: FormData) {
  const id = await parentId();
  const clerkUser = await currentUser();
  const email =
    clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress ?? "";
  const result = await redeemReferralCredit({
    parentId: id,
    parentEmail: email,
    playerId: text(formData.get("playerId")),
    giftCode: text(formData.get("giftCode")),
    creditId: text(formData.get("creditId")) || null,
  });
  revalidatePath("/parent");
  redirect(result.ok ? "/parent" : "/parent/checkout?credit=unavailable");
}

export async function requestRefund(formData: FormData) {
  const id = await parentId();
  await refundListing(id, text(formData.get("subscriptionId")));
  revalidatePath("/parent");
  revalidatePath("/coach/search");
  redirect("/parent");
}
