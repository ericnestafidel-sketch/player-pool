import { unsubscribeByToken } from "@/lib/new-player-alert";

/**
 * One-click unsubscribe from new-player emails. The link carries a random per-coach token, so no
 * sign-in is needed. GET is the emailed link. POST serves the List-Unsubscribe-Post header.
 * It only switches the alert off for that coach. It shows no personal data.
 */
async function handle(context: { params: Promise<{ token: string }> }, html: boolean): Promise<Response> {
  const { token } = await context.params;
  let ok = false;
  try {
    ok = await unsubscribeByToken(token);
  } catch (error) {
    console.error("Unsubscribe failed", error instanceof Error ? error.name : "");
  }
  const headers = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store" };
  if (!html) return new Response(null, { status: ok ? 200 : 404, headers });
  const message = ok
    ? "You're unsubscribed. You won't get new-player emails from Player Pool anymore. You can turn them back on any time from your coach profile after you sign in."
    : "That unsubscribe link isn't valid. If you still get these emails, sign in and turn them off from your coach profile.";
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Player Pool email settings</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>Player Pool</h1><p>${message}</p><p><a href="/coach/profile">Coach profile</a></p></body></html>`;
  return new Response(body, {
    status: ok ? 200 : 404,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handle(context, true);
}

export async function POST(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handle(context, false);
}
