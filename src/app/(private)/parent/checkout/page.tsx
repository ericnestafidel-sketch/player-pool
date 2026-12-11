import { connection } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { players } from "@/db/schema";
import { getDb } from "@/db";
import { parentCreditsForEmail } from "@/lib/referral";
import { coachReferralsEnabled, paidPlansLive } from "@/lib/referral-rules";
import { formatPlayerLabel } from "@/lib/safety";
import { getRequestViewer, usesParentArea } from "@/lib/viewer";
import { redeemSeasonCredit } from "./actions";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ credit?: string }>;
}) {
  return (
    <Suspense fallback={<main className="parent-panel">Loading…</main>}>
      <Checkout searchParams={searchParams} />
    </Suspense>
  );
}

async function Checkout({ searchParams }: { searchParams: Promise<{ credit?: string }> }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!usesParentArea(viewer)) redirect("/parent");
  const query = await searchParams;
  const showCredit = coachReferralsEnabled() && paidPlansLive();
  const clerkUser = showCredit ? await currentUser() : null;
  const email =
    clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress ?? "";
  const db = getDb();
  const creditRows = showCredit ? await parentCreditsForEmail(email) : [];
  const playerRows =
    showCredit && db
      ? await db
          .select({ id: players.id, publicNumber: players.publicNumber })
          .from(players)
          .where(and(eq(players.parentId, viewer.userId), isNull(players.deletedAt)))
      : [];
  return (
    <main className="parent-panel">
      <p className="meta">
        <Link href="/parent">Back to your players</Link>
      </p>
      {query.credit === "unavailable" ? <p className="field-error">That credit could not be applied.</p> : null}
      {showCredit ? (
        <form action={redeemSeasonCredit} className="section-card">
          <h1>Checkout</h1>
          <h2>Use a free season credit</h2>
          <p>
            One free parent-season listing for one player. No cash value. A credit given during the free launch waits
            until paid listings are open.
          </p>
          {playerRows.length === 0 ? (
            <p>Add a player before you can use a credit.</p>
          ) : (
            <>
              <label htmlFor="playerId">Player</label>
              <select id="playerId" name="playerId" required defaultValue={playerRows[0]?.id}>
                {playerRows.map((player) => (
                  <option key={player.id} value={player.id}>
                    {formatPlayerLabel(player.publicNumber)}
                  </option>
                ))}
              </select>
              {creditRows[0] ? <input type="hidden" name="creditId" value={creditRows[0].id} /> : null}
              <label htmlFor="giftCode">Gift code, if you have one</label>
              <input id="giftCode" name="giftCode" autoComplete="off" />
              <button className="btn gold" type="submit">
                Apply credit
              </button>
            </>
          )}
        </form>
      ) : null}
      {showCredit ? null : (
        <>
          <h1>Payments are not open yet</h1>
          <p className="lead">
            Paid listings are not available right now. During the first 100 player launch, your first
            season is free when you add a player. No checkout is needed.
          </p>
          <p className="meta">
            Player Pool memberships do not auto-renew. You pay once for the season or period you
            choose and are never charged again unless you choose to.
          </p>
        </>
      )}
    </main>
  );
}
