import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { PARENT_NEED_CATCHUP_CONFIRM, runParentNeedCatchup } from "@/lib/parent-need-alert";

const NO_STORE = { "Cache-Control": "no-store" };

export const maxDuration = 60;

/**
 * POST /api/admin/need-alerts/catchup  (Authorization: Bearer $ADMIN_API_TOKEN)
 * One-time catch-up for Needs already on the board. Age group and 25 miles only.
 * Body omitted, or { dryRun: true }, counts matches and sends nothing.
 * To send: { dryRun: false, confirm: "send-parent-need-catchup", ids: [needId, ...] }.
 * Idempotent: a parent already in the sent-log is not emailed again.
 */
export async function POST(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  let body: Record<string, unknown> = {};
  const text = await request.text();
  if (text.trim()) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      return Response.json({ ok: false, error: "Send a JSON object." }, { status: 400, headers: NO_STORE });
    }
  }
  const dryRun = body.dryRun !== false;
  const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string") : [];
  if (!dryRun && body.confirm !== PARENT_NEED_CATCHUP_CONFIRM) {
    return Response.json(
      { ok: false, error: "Dry-run is the default. To send, pass dryRun false and the confirm phrase." },
      { status: 400, headers: NO_STORE },
    );
  }
  const result = await runParentNeedCatchup({ dryRun, ids });
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400, headers: NO_STORE });
  }
  return Response.json(result, { headers: NO_STORE });
}
