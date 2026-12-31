import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { parseAnnouncementBody, runAnnouncement } from "@/lib/announcement-mail";

const NO_STORE = { "Cache-Control": "no-store" };

export const maxDuration = 60;

/**
 * POST /api/admin/announcements  (Authorization: Bearer $ADMIN_API_TOKEN)
 * Body: { key, subject, text, dryRun }.
 * dryRun omitted or true returns { recipientCount, parents, coaches } and sends nothing.
 * dryRun false sends from notifications@, idempotent per key and recipient, and resumes on re-call.
 */
export async function POST(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  let body: Record<string, unknown> = {};
  const raw = await request.text();
  if (raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      return Response.json({ ok: false, error: "Send a JSON object." }, { status: 400, headers: NO_STORE });
    }
  }
  const parsed = parseAnnouncementBody(body);
  if (!parsed.ok) {
    return Response.json({ ok: false, error: parsed.error }, { status: 400, headers: NO_STORE });
  }
  const result = await runAnnouncement(parsed);
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400, headers: NO_STORE });
  }
  if (result.dryRun) {
    return Response.json(
      {
        recipientCount: result.recipientCount,
        parents: result.parents,
        coaches: result.coaches,
      },
      { headers: NO_STORE },
    );
  }
  return Response.json(
    {
      sent: result.sent,
      skipped: result.skipped,
      failed: result.failed,
      remaining: result.remaining,
    },
    { headers: NO_STORE },
  );
}
