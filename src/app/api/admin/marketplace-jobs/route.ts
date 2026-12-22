import { adminApiAuthorized, unauthorized } from "@/lib/admin-api-auth";
import { runNeedFillChecks } from "@/lib/need-fill-check";
import { runReplyNudges } from "@/lib/contact-reply";

const NO_STORE = { "Cache-Control": "no-store" };

function cronAuthorized(request: Request): boolean {
  const secret = process.env["CRON_SECRET"];
  return Boolean(secret && request.headers.get("authorization") === `Bearer ${secret}`);
}

/**
 * Manual run of the 48h Need filled-check and 24h reply-nudge jobs.
 * Auth: ADMIN_API_TOKEN or CRON_SECRET. Counts only. Does not add a Vercel cron.
 */
export async function POST(request: Request) {
  if (!adminApiAuthorized(request) && !cronAuthorized(request)) return unauthorized();
  const fillChecks = await runNeedFillChecks();
  const replyNudges = await runReplyNudges();
  return Response.json({ ok: true, fillChecks, replyNudges }, { headers: NO_STORE });
}
