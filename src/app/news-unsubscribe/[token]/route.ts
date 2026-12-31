import { unsubscribeNewsByToken } from "@/lib/announcement-mail";

/**
 * One-click unsubscribe from Player Pool news emails.
 * The HMAC token is tied to the account. GET is the emailed link. POST serves List-Unsubscribe-Post.
 * Account emails and match alerts stay on.
 */
async function handle(context: { params: Promise<{ token: string }> }, html: boolean): Promise<Response> {
  const { token } = await context.params;
  let ok = false;
  try {
    ok = await unsubscribeNewsByToken(token);
  } catch (error) {
    console.error("News unsubscribe failed", error instanceof Error ? error.name : "");
  }
  const headers = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store" };
  if (!html) return new Response(null, { status: ok ? 200 : 404, headers });
  const message = ok
    ? "You're unsubscribed from Player Pool news. Account emails and match alerts stay on. You can turn news back on from your parent page or coach profile after you sign in."
    : "That unsubscribe link isn't valid. If you still get Player Pool news, sign in and turn it off from your parent page or coach profile.";
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Player Pool email settings</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>Player Pool</h1><p>${message}</p><p><a href="/parent">Parent page</a> · <a href="/coach/profile">Coach profile</a></p></body></html>`;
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
