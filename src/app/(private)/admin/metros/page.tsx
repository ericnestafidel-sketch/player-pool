import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { METRO_COACH_THRESHOLD, METRO_PARENT_THRESHOLD } from "@/lib/metro-request";
import { loadAdminMetroRequests } from "@/lib/metro-request-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Metro requests",
  robots: { index: false, follow: false },
};

function progressLabel(count: number, threshold: number): string {
  return `${count} / ${threshold}`;
}

export default function AdminMetrosPage() {
  return (
    <Suspense fallback={<main className="admin">Loading metro requests…</main>}>
      <Metros />
    </Suspense>
  );
}

async function Metros() {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const adminState = await ensureAdminRecord(viewer.userId);
  if (adminState !== "ready") {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Metro requests</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const data = await loadAdminMetroRequests();
  if (!data) {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Metro requests</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  return (
    <main className="admin">
      <AdminNav />
      <h1>Metro requests</h1>
      <p className="lead">
        Counts by metro, split into coaches and parents. A metro opens at {METRO_COACH_THRESHOLD} coach
        requests or {METRO_PARENT_THRESHOLD} parent requests. In-state Indiana, Illinois, and Ohio rows
        stay stored, are marked misrouted, and do not count. The request list below is admin-only and
        includes waitlist emails. After the in-state guardrail, new in-state submits should be 0.
      </p>
      <p>
        <Link href="/admin/metros/export">Download CSV</Link>
      </p>
      <section className="section-card">
        <h2>Counts by metro</h2>
        {data.counts.length === 0 ? <p className="meta">No metro requests yet.</p> : null}
        {data.counts.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Metro</th>
                  <th>Coaches</th>
                  <th>Parents</th>
                  <th>Total</th>
                  <th>Coach progress</th>
                  <th>Parent progress</th>
                  <th>Threshold</th>
                </tr>
              </thead>
              <tbody>
                {data.counts.map((row) => (
                  <tr key={row.metro}>
                    <td>{row.metro}</td>
                    <td>{row.coaches}</td>
                    <td>{row.parents}</td>
                    <td>{row.total}</td>
                    <td>{progressLabel(row.coaches, row.coachThreshold)}</td>
                    <td>{progressLabel(row.parents, row.parentThreshold)}</td>
                    <td>{row.opened ? "Reached" : "Open"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <section className="section-card">
        <h2>Each metro request</h2>
        <p className="meta">Admin only. Emails stay off public pages.</p>
        {data.rows.length === 0 ? <p className="meta">No metro requests yet.</p> : null}
        {data.rows.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Metro</th>
                  <th>Role</th>
                  <th>Created</th>
                  <th>Misrouted</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={`${row.email}:${row.metroKey}:${row.createdAt.toISOString()}`}>
                    <td>{row.email}</td>
                    <td>{row.metro}</td>
                    <td>{row.role}</td>
                    <td>{row.createdAt.toISOString()}</td>
                    <td>{row.misrouted ? "Yes" : "No"}</td>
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
