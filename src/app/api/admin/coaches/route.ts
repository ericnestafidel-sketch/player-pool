import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { lookupCoach } from "@/lib/on-behalf-need";


/**
 * GET /api/admin/coaches?email=<email>  or  ?id=<coachId>   (Authorization: Bearer $ADMIN_API_TOKEN)
 * Returns only { ok, exists, approved, status }. No name, email, or phone.
 */
export async function GET(request: Request) {
  if (!adminApiAuthorized(request)) return unauthorized();
  const params = new URL(request.url).searchParams;
  const coach = await lookupCoach({
    coachEmail: params.get("email") ?? "",
    coachId: params.get("id") ?? "",
  });
  if ("error" in coach) {
    return Response.json({ ok: false, error: coach.error }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { ok: true, exists: coach.exists, approved: coach.approved, status: coach.status },
    { headers: { "Cache-Control": "no-store" } },
  );
}
