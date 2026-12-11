import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadGiftCredit } from "@/lib/referral";

export const metadata: Metadata = {
  title: "Season credit",
  robots: { index: false, follow: false },
};

export default function GiftCreditPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Gift params={params} />
    </Suspense>
  );
}

async function Gift({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const { code } = await params;
  const credit = await loadGiftCredit(code);
  if (!credit) notFound();
  const used = credit.status === "redeemed";
  const expired = credit.status === "expired" || credit.status === "revoked";
  return (
    <main className="form-wrap">
      <h1>A free season listing</h1>
      {used ? (
        <p className="lead">This credit has already been used for one player season.</p>
      ) : expired ? (
        <p className="lead">This credit is no longer available.</p>
      ) : (
        <>
          <p className="lead">
            One free season listing for one player, redeemable when paid listings launch. No cash value, and it
            cannot be sold or exchanged for cash.
          </p>
          <p>
            If you list a player during the free launch, this credit waits for the first paid season. Sign in with
            the parent account that should receive it.
          </p>
          <Link className="btn navy" href="/sign-in">
            Sign in
          </Link>
        </>
      )}
    </main>
  );
}
