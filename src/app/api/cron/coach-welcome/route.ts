import { sendPendingCoachWelcomes } from "@/lib/coach-welcome";

/**
 * Daily Vercel cron. Sends the one-time coach welcome email to approved coaches who have not had it
 * (coaches approved before it existed, or a send that failed). Each coach is claimed with
 * welcome_emailed_at first, so nobody gets it twice. Returns counts only.
 */
export async function GET(request: Request) {
  const secret = process.env["CRON_SECRET"];
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await sendPendingCoachWelcomes();
  console.info("Coach welcome catch-up", JSON.stringify(result));
  return Response.json(result);
}
