import { NextResponse } from "next/server";
import { loadSignupDraftById } from "@/lib/draft-store";
import { verifyDraftResumeToken } from "@/lib/draft-resume";
import { FUNNEL_COOKIE, FUNNEL_COOKIE_MAX_AGE, isFunnelSessionKey } from "@/lib/funnel";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { DRAFT_RESUME_COOKIE, isDraftFirstPayload } from "@/lib/signup-draft";

function page(title: string, message: string, status: number): Response {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>${title}</h1><p>${message}</p></body></html>`;
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * Signed resume link. Reopens one unfinished parent draft at the preview/code step.
 * It does not sign anyone in and does not expose the draft to anyone else.
 */
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const verified = verifyDraftResumeToken(token);
  if (!verified.ok) {
    const message =
      verified.reason === "expired"
        ? "That resume link expired. Start again from the sign-up page."
        : "Ask for a new link from the sign-up page.";
    return page("That link is not valid", message, 404);
  }
  const draft = await loadSignupDraftById(verified.draftId);
  if (!draft?.parent || !isDraftFirstPayload(draft.parent)) {
    return page(
      "That sign-up link is no longer active",
      "Start again from the sign-up page, or sign in if you already have an account.",
      404,
    );
  }
  const existingSession = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${FUNNEL_COOKIE}=`))
    ?.slice(FUNNEL_COOKIE.length + 1);
  const sessionKey = isFunnelSessionKey(existingSession) ? existingSession : crypto.randomUUID();
  await recordFunnelEvent({
    audience: "parent",
    event: "resume_link_clicked",
    step: "resume",
    sessionKey,
  });
  const response = NextResponse.redirect(new URL("/sign-up", request.url), 303);
  response.cookies.set(DRAFT_RESUME_COOKIE, draft.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  if (!isFunnelSessionKey(existingSession)) {
    response.cookies.set(FUNNEL_COOKIE, sessionKey, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: FUNNEL_COOKIE_MAX_AGE,
    });
  }
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
