import { ensureAdminRecord } from "@/lib/accounts";
import { loadAdminMetroRequests } from "@/lib/metro-request-store";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";

export async function GET() {
  const viewer = await getRequestViewer();
  if (!viewer) return new Response("Sign in required.", { status: 401 });
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) return new Response("Not found.", { status: 404 });
  const adminState = await ensureAdminRecord(viewer.userId);
  if (adminState !== "ready") return new Response("Database is not configured yet.", { status: 503 });
  const data = await loadAdminMetroRequests();
  if (!data) return new Response("Database is not configured yet.", { status: 503 });
  return new Response(data.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="player-pool-metro-requests.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
