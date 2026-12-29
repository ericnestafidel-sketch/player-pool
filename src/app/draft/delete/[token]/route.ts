import { deleteSignupDraftById } from "@/lib/draft-store";
import { verifyDraftDeleteToken } from "@/lib/draft-resume";

/**
 * Signed delete-my-draft link from the one resume reminder.
 * GET shows the result. It does not sign anyone in or show draft fields.
 */
async function handle(context: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await context.params;
  const verified = verifyDraftDeleteToken(token);
  let ok = false;
  if (verified.ok) {
    try {
      ok = await deleteSignupDraftById(verified.draftId);
    } catch (error) {
      console.error("Draft delete failed", error instanceof Error ? error.name : "");
    }
  }
  const message = ok
    ? "That unfinished listing draft is deleted. We will not email you about it."
    : verified.ok
      ? "That draft is already gone."
      : verified.reason === "expired"
        ? "That delete link expired."
        : "That delete link isn't valid.";
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Player Pool draft</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>Player Pool</h1><p>${message}</p></body></html>`;
  return new Response(body, {
    status: verified.ok ? 200 : 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handle(context);
}
