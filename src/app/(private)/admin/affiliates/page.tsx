import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { loadAffiliateAdmin } from "@/lib/affiliate-store";
import { digestHasPersonalData } from "@/lib/affiliate";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { markPayoutPaid } from "./actions";

export const metadata: Metadata = {
  title: "Affiliate report",
  robots: { index: false, follow: false },
};

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function AffiliatesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; count?: string }>;
}) {
  return (
    <Suspense fallback={<main className="admin">Loading affiliate report…</main>}>
      <Affiliates searchParams={searchParams} />
    </Suspense>
  );
}

async function Affiliates({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; count?: string }>;
}) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const adminState = await ensureAdminRecord(viewer.userId);
  const params = await searchParams;
  if (adminState !== "ready") {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Affiliate report</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const data = await loadAffiliateAdmin();
  if (!data) {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Affiliate report</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  return (
    <main className="admin">
      <AdminNav />
      <h1>Affiliate report</h1>
      <p className="lead">
        First affiliate link wins for 90 days. A player pays $5 after 14 days live. A coach Need pays $10
        after hand approval and a live Need. There is no cap. Payouts are marked by hand for a finished
        month. TEST, duplicate, and deleted-before-day-14 listings do not verify.
      </p>
      {params.notice === "paid" ? <p className="meta">Marked {params.count ?? "0"} payouts paid.</p> : null}
      {params.notice === "failed" ? <p className="field-error">That month could not be marked paid.</p> : null}
      {data.reports.length === 0 ? <p>No attributed sign-ups yet.</p> : null}
      {data.reports.map((report) => (
        <section className="section-card" key={report.source}>
          <h2>{report.source}</h2>
          <p className="meta">Campaigns: {report.campaigns.join(", ") || "none"}</p>
          <ul>
            <li>Player signups: {report.playerSignups}</li>
            <li>Player verified: {report.playerVerified}</li>
            <li>Player pending: {report.playerPending}</li>
            <li>Coach signups: {report.coachSignups}</li>
            <li>Coach Needs live: {report.needsLive}</li>
            <li>Coach Needs pending: {report.needsPending}</li>
            <li>Owed: {money(report.owedCents)}</li>
            <li>Paid: {money(report.paidCents)}</li>
            <li>Payout months: {report.payoutMonths.join(", ") || "none yet"}</li>
          </ul>
          <form action={markPayoutPaid}>
            <input type="hidden" name="source" value={report.source} />
            <input type="hidden" name="month" value={data.priorMonth} />
            <button className="btn navy" type="submit">
              Mark {data.priorMonth} paid
            </button>
          </form>
        </section>
      ))}
      <h2>Creator digest</h2>
      <p className="meta">
        No creator email addresses are on file, so this digest is prepared and not sent. A line is a type,
        a date, a state, and an age group.
      </p>
      {data.digests.length === 0 ? <p>Nothing to digest today.</p> : null}
      {data.digests.map((digest) => (
        <section key={digest.source}>
          <h3>{digest.source}</h3>
          <p className="meta">Not sent: {digest.delivery.reason.replaceAll("_", " ")}.</p>
          {digestHasPersonalData(digest.body) ? (
            <p className="field-error">This digest was held back because it contained personal data.</p>
          ) : (
            <pre>{digest.body}</pre>
          )}
        </section>
      ))}
    </main>
  );
}
