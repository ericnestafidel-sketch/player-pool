import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { loadEmailHealth } from "@/lib/email-health";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { clearSuppressionAction } from "./actions";

export const metadata: Metadata = {
  title: "Email health",
  robots: { index: false, follow: false },
};

function formatWhen(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Indiana/Indianapolis",
  }).format(value);
}

export default function AdminEmailHealthPage() {
  return (
    <Suspense fallback={<main className="admin">Loading email health…</main>}>
      <EmailHealth />
    </Suspense>
  );
}

async function EmailHealth() {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  await ensureAdminRecord(viewer.userId);
  const health = await loadEmailHealth();
  const active = health.suppressions.filter((row) => row.clearedAt === null);
  return (
    <main className="admin">
      <AdminNav />
      <h1>Email health</h1>
      <p className="lead">
        Bounce, complaint, and delivery-failure events from Resend. Hard bounces and complaints
        suppress later automated mail to that address. Clear a suppression after the inbox is fixed.
      </p>
      <section className="section-card">
        <h2>Counts</h2>
        <ul>
          <li>Bounces: {health.bounceCount}</li>
          <li>Complaints: {health.complaintCount}</li>
          <li>Delivery failures: {health.failureCount}</li>
          <li>Active suppressions: {active.length}</li>
        </ul>
      </section>
      <section className="section-card">
        <h2>Recent bounce and complaint log</h2>
        {health.events.length === 0 ? <p className="meta">No bounce, complaint, or failure events yet.</p> : null}
        {health.events.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Type</th>
                  <th>Recipient</th>
                  <th>Bounce</th>
                </tr>
              </thead>
              <tbody>
                {health.events.map((event) => (
                  <tr key={event.eventId}>
                    <td>{formatWhen(event.createdAt)}</td>
                    <td>{event.eventType}</td>
                    <td>{event.recipient || "—"}</td>
                    <td>{event.bounceType || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <section className="section-card">
        <h2>Suppressed addresses</h2>
        {health.suppressions.length === 0 ? <p className="meta">No suppressed addresses.</p> : null}
        {health.suppressions.map((row) => (
          <div className="search-alert-row" key={row.email}>
            <p className="meta">
              {row.email} · {row.reason} · {formatWhen(row.createdAt)}
              {row.clearedAt ? ` · cleared ${formatWhen(row.clearedAt)}` : ""}
            </p>
            {row.clearedAt ? null : (
              <form action={clearSuppressionAction}>
                <input type="hidden" name="email" value={row.email} />
                <button className="btn-info" type="submit">
                  Clear suppression
                </button>
              </form>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
