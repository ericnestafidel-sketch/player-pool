import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { reassignNeed } from "@/lib/on-behalf-need";
import { isPlayerId } from "@/lib/player-access";

const NO_STORE = { "Cache-Control": "no-store" };

function str(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

/**
 * POST /api/admin/needs/reassign  (Authorization: Bearer $ADMIN_API_TOKEN)
 * Body: { needId, coachEmail | coachId }
 * Moves a Need onto an approved coach. 404 if that coach does not exist, 409 if they are not approved.
 * Relay threads for parents who already applied move with the Need.
 */
export async function POST(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "Send a JSON object." }, { status: 400, headers: NO_STORE });
  }
  const needId = str(body.needId);
  if (!needId) {
    return Response.json({ ok: false, error: "Give the Need id (needId)." }, { status: 400, headers: NO_STORE });
  }
  if (!isPlayerId(needId)) {
    return Response.json({ ok: false, error: "No Need with that id." }, { status: 404, headers: NO_STORE });
  }
  const coachEmail = str(body.coachEmail);
  const coachId = str(body.coachId);
  if (!coachEmail && !coachId) {
    return Response.json(
      { ok: false, error: "Give the coach's account email (coachEmail) or id (coachId)." },
      { status: 400, headers: NO_STORE },
    );
  }
  const result = await reassignNeed(needId, { coachEmail, coachId });
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: result.status, headers: NO_STORE });
  }
  return Response.json(
    { ok: true, id: result.id, coachId: result.coachId, relayed: result.relayed },
    { headers: NO_STORE },
  );
}
