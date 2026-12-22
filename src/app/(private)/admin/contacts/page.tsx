import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { listStuckContacts, loadRecentContacts, loadReplySpeedMetrics } from "@/lib/contact-reply";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { runMarketplaceJobsNow } from "./actions";

export const metadata: Metadata = {
  title: "Contacts",
  robots: { index: false, follow: false },
};

function formatRate(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const hours = ms / (60 * 60 * 1000);
  if (hours < 1) return `${Math.round(ms / 60000)} min`;
  return `${Math.round(hours * 10) / 10} h`;
}

function formatSentWhen(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Indiana/Indianapolis",
  }).format(value);
}

export default function AdminContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ ran?: string }>;
}) {
  return (
    <Suspense fallback={<main className="admin">Loading contacts…</main>}>
      <Contacts searchParams={searchParams} />
    </Suspense>
  );
}

async function Contacts({ searchParams }: { searchParams: Promise<{ ran?: string }> }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  await ensureAdminRecord(viewer.userId);
  const params = await searchParams;
  const [stuck, metrics, recent] = await Promise.all([
    listStuckContacts(),
    loadReplySpeedMetrics(),
    loadRecentContacts(),
  ]);
  return (
    <main className="admin">
      <AdminNav />
      <h1>Contacts</h1>
      <p className="lead">
        Stuck threads are unanswered for more than 24 hours. TEST / admin-test players are left out of
        these totals. This page does not show emails, phones, towns, or parent names.
      </p>
      {params.ran === "1" ? <p className="meta">Daily fill-check and reply-nudge jobs ran.</p> : null}
      <form action={runMarketplaceJobsNow}>
        <button className="btn navy" type="submit">
          Run fill-check and reply-nudge jobs
        </button>
      </form>
      <section className="section-card">
        <h2>Reply speed</h2>
        <ul>
          <li>Total contacts: {metrics.total}</li>
          <li>
            Replied: {metrics.replied} ({formatRate(metrics.replyRate)})
          </li>
          <li>
            Replied within 24 hours: {metrics.repliedWithin24h} ({formatRate(metrics.repliedWithin24hRate)})
          </li>
          <li>Median time to first reply: {formatDuration(metrics.medianMs)}</li>
          <li>Average time to first reply: {formatDuration(metrics.averageMs)}</li>
        </ul>
      </section>
      <section className="section-card">
        <h2>Stuck contacts</h2>
        {stuck.length === 0 ? <p className="meta">No unanswered contacts older than 24 hours.</p> : null}
        {stuck.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Age</th>
                  <th>Opened by</th>
                  <th>Waiting on</th>
                  <th>Age group</th>
                  <th>County</th>
                  <th>Nudge</th>
                  <th>Player</th>
                </tr>
              </thead>
              <tbody>
                {stuck.map((row) => (
                  <tr key={row.id}>
                    <td>{row.ageHours} h</td>
                    <td>{row.openedBy}</td>
                    <td>{row.recipientRole}</td>
                    <td>{row.ageGroup}</td>
                    <td>
                      {row.county}, {row.state}
                    </td>
                    <td>{row.nudgeSent ? "sent" : "not yet"}</td>
                    <td>{row.playerLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <section className="section-card">
        <h2>Recent contacts</h2>
        <p className="meta">Newest 50 real contacts. TEST / admin-test players are left out.</p>
        {recent.length === 0 ? <p className="meta">No real contacts yet.</p> : null}
        {recent.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Age group</th>
                  <th>County / State</th>
                  <th>Status</th>
                  <th>Time to first reply</th>
                  <th>Nudge sent</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((row, index) => (
                  <tr key={`${row.sentAt.toISOString()}-${index}`}>
                    <td>{formatSentWhen(row.sentAt)}</td>
                    <td>{row.ageGroup}</td>
                    <td>{row.location}</td>
                    <td>{row.status}</td>
                    <td>{row.replyTime}</td>
                    <td>{row.nudgeSent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </main>
  );
}
