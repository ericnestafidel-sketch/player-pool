import { coachWelcomeDiagnostics, sendPendingCoachWelcomes } from "@/lib/coach-welcome";

/**
 * Daily Vercel cron. Sends the one-time coach welcome email to approved coaches who have not had it
 * (coaches approved before it existed, or a send that failed). Each coach is claimed with
 * welcome_emailed_at first, so nobody gets it twice. Returns counts only, plus diagnostic counts
 * (no names or emails) that show why nothing was due.
 */
export async function GET(request: Request) {
  const secret = process.env["CRON_SECRET"];
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await sendPendingCoachWelcomes();
  const diagnostics = await coachWelcomeDiagnostics();
  console.info("Coach welcome catch-up", JSON.stringify(result));
  console.info("Coach welcome diagnostics", JSON.stringify(diagnostics));
  return Response.json({ ...result, diagnostics });
}
