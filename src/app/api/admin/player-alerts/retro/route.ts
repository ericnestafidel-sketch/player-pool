import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import {
  parseRetroBody,
  runPlayerAlertRetro,
  toRetroHttpBody,
  type RetroRunInput,
  type RetroRunResult,
} from "@/lib/player-alert-retro";

const NO_STORE = { "Cache-Control": "no-store" };

export const maxDuration = 60;

/**
 * POST /api/admin/player-alerts/retro  (Authorization: Bearer $ADMIN_API_TOKEN)
 * One Need. Without confirm "SEND_RETRO_MATCH_ALERTS", counts matches and sends nothing.
 * With that exact confirm, sends the standard parent Need alert for matches not yet notified,
 * and the standard new-player coach alert for matches created in the last sinceDays (default 7),
 * or for one playerNumber. The JSON body is counts and booleans only.
 */
export async function handlePlayerAlertRetro(
  request: Request,
  run: (input: RetroRunInput) => Promise<RetroRunResult> = runPlayerAlertRetro,
): Promise<Response> {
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
  const parsed = parseRetroBody(body);
  if (!parsed.ok) {
    return Response.json({ ok: false, error: parsed.error }, { status: 400, headers: NO_STORE });
  }
  const result = await run(parsed);
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400, headers: NO_STORE });
  }
  return Response.json(toRetroHttpBody(result), { headers: NO_STORE });
}

export function POST(request: Request) {
  return handlePlayerAlertRetro(request);
}
