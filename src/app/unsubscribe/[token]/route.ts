import { unsubscribeParentNeedAlertsByToken } from "@/lib/parent-need-alert";
import { unsubscribeByToken } from "@/lib/new-player-alert";

/**
 * One-click unsubscribe. The link carries a random token, so no sign-in is needed.
 * A coach token turns off new-player emails. A parent token turns off Need-match emails.
 * GET is the emailed link. POST serves the List-Unsubscribe-Post header.
 * It shows no personal data.
 */
async function resolveToken(token: string): Promise<"coach" | "parent" | "invalid"> {
  if (await unsubscribeByToken(token)) return "coach";
  if (await unsubscribeParentNeedAlertsByToken(token)) return "parent";
  return "invalid";
}

async function handle(context: { params: Promise<{ token: string }> }, html: boolean): Promise<Response> {
  const { token } = await context.params;
  let result: "coach" | "parent" | "invalid" = "invalid";
  try {
    result = await resolveToken(token);
  } catch (error) {
    console.error("Unsubscribe failed", error instanceof Error ? error.name : "");
  }
  const headers = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store" };
  if (!html) return new Response(null, { status: result === "invalid" ? 404 : 200, headers });
  const message =
    result === "coach"
      ? "You're unsubscribed. You won't get new-player emails from Player Pool anymore. You can turn them back on any time from your coach profile after you sign in."
      : result === "parent"
        ? "You're unsubscribed. You won't get emails when a new Need matches your player. You can turn them back on any time from your parent page after you sign in."
        : "That unsubscribe link isn't valid. If you still get these emails, sign in and turn them off from your coach profile or your parent page.";
  const links =
    result === "parent"
      ? `<p><a href="/parent">Parent page</a></p>`
      : result === "coach"
        ? `<p><a href="/coach/profile">Coach profile</a></p>`
        : `<p><a href="/coach/profile">Coach profile</a> · <a href="/parent">Parent page</a></p>`;
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Player Pool email settings</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>Player Pool</h1><p>${message}</p>${links}</body></html>`;
  return new Response(body, {
    status: result === "invalid" ? 404 : 200,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handle(context, true);
}

export async function POST(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handle(context, false);
}
