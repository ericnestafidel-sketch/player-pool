import { ensureAdminRecord } from "@/lib/accounts";
import type { AttributionFilters } from "@/lib/attribution-admin";
import { loadAttributionAdmin } from "@/lib/utm-admin-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const viewer = await getRequestViewer();
  if (!viewer) return new Response("Sign in required.", { status: 401 });
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) return new Response("Not found.", { status: 404 });
  const adminState = await ensureAdminRecord(viewer.userId);
  if (adminState !== "ready") return new Response("Database is not configured yet.", { status: 503 });
  const url = new URL(request.url);
  const filters: AttributionFilters = {
    kind: url.searchParams.get("kind") ?? undefined,
    utm_source: url.searchParams.get("utm_source") ?? undefined,
    utm_medium: url.searchParams.get("utm_medium") ?? undefined,
    utm_campaign: url.searchParams.get("utm_campaign") ?? undefined,
    utm_content: url.searchParams.get("utm_content") ?? undefined,
    utm_term: url.searchParams.get("utm_term") ?? undefined,
  };
  const data = await loadAttributionAdmin(filters);
  if (!data) return new Response("Database is not configured yet.", { status: 503 });
  return new Response(data.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="player-pool-attribution.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
