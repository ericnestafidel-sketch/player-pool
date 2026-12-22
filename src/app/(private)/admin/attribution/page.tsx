import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import type { AttributionCountRow, AttributionFilters } from "@/lib/attribution-admin";
import { loadAttributionAdmin } from "@/lib/utm-admin-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Signup attribution",
  robots: { index: false, follow: false },
};

type Search = {
  kind?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
};

export default function AttributionPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <Suspense fallback={<main className="admin">Loading attribution…</main>}>
      <Attribution searchParams={searchParams} />
    </Suspense>
  );
}

function CountTable({ title, rows }: { title: string; rows: AttributionCountRow[] }) {
  return (
    <section className="section-card">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="meta">No completed sign-ups yet.</p> : null}
      {rows.length > 0 ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Value</th>
                <th>Players</th>
                <th>Coaches</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.key}</td>
                  <td>{row.players}</td>
                  <td>{row.coaches}</td>
                  <td>{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function queryFrom(filters: AttributionFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

async function Attribution({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const adminState = await ensureAdminRecord(viewer.userId);
  const params = await searchParams;
  const filters: AttributionFilters = {
    kind: params.kind,
    utm_source: params.utm_source,
    utm_medium: params.utm_medium,
    utm_campaign: params.utm_campaign,
    utm_content: params.utm_content,
    utm_term: params.utm_term,
  };
  if (adminState !== "ready") {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Signup attribution</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const data = await loadAttributionAdmin(filters);
  if (!data) {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Signup attribution</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const exportHref = `/admin/attribution/export${queryFrom(filters)}`;
  return (
    <main className="admin">
      <AdminNav />
      <h1>Signup attribution</h1>
      <p className="lead">
        First-touch campaign tags saved on completed player listings and coach applications. TEST and
        admin-test records are left out. Use this to count sign-ups by ad angle (`utm_content`) and city
        (`utm_term`) without Meta.
      </p>
      <p>
        Completed players: <strong>{data.summary.players}</strong>. Coach sign-ups:{" "}
        <strong>{data.summary.coaches}</strong>.
      </p>
      <CountTable title="By utm_content" rows={data.summary.byContent} />
      <CountTable title="By utm_term" rows={data.summary.byTerm} />
      <CountTable title="By utm_source" rows={data.summary.bySource} />
      <CountTable title="By utm_medium" rows={data.summary.byMedium} />
      <CountTable title="By utm_campaign" rows={data.summary.byCampaign} />
      <section className="section-card">
        <h2>Filter</h2>
        <form method="get">
          <label htmlFor="kind">Kind</label>
          <select id="kind" name="kind" defaultValue={filters.kind ?? ""}>
            <option value="">All</option>
            <option value="player">Players</option>
            <option value="coach">Coaches</option>
          </select>
          <label htmlFor="utm_content">utm_content</label>
          <input id="utm_content" name="utm_content" defaultValue={filters.utm_content ?? ""} />
          <label htmlFor="utm_term">utm_term</label>
          <input id="utm_term" name="utm_term" defaultValue={filters.utm_term ?? ""} />
          <label htmlFor="utm_source">utm_source</label>
          <input id="utm_source" name="utm_source" defaultValue={filters.utm_source ?? ""} />
          <label htmlFor="utm_medium">utm_medium</label>
          <input id="utm_medium" name="utm_medium" defaultValue={filters.utm_medium ?? ""} />
          <label htmlFor="utm_campaign">utm_campaign</label>
          <input id="utm_campaign" name="utm_campaign" defaultValue={filters.utm_campaign ?? ""} />
          <button className="btn navy" type="submit">
            Apply filters
          </button>
        </form>
        <p>
          <Link href={exportHref}>Download CSV</Link>
        </p>
      </section>
      <section className="section-card">
        <h2>Matching sign-ups</h2>
        <p className="meta">
          Showing {data.rows.length} row{data.rows.length === 1 ? "" : "s"}. Filtered players:{" "}
          {data.filteredSummary.players}. Filtered coaches: {data.filteredSummary.coaches}.
        </p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>When</th>
                <th>Content</th>
                <th>Term</th>
                <th>Source</th>
                <th>Medium</th>
                <th>Campaign</th>
                <th>Landing</th>
                <th>Age</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, index) => (
                <tr key={`${row.kind}-${row.createdAt.toISOString()}-${index}`}>
                  <td>{row.kind}</td>
                  <td>{row.createdAt.toISOString()}</td>
                  <td>{row.utmContent || "—"}</td>
                  <td>{row.utmTerm || "—"}</td>
                  <td>{row.utmSource || "—"}</td>
                  <td>{row.utmMedium || "—"}</td>
                  <td>{row.utmCampaign || "—"}</td>
                  <td>{row.landingPage || "—"}</td>
                  <td>{row.ageGroup || "—"}</td>
                  <td>{row.state || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
