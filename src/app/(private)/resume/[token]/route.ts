import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { signupDrafts } from "@/db/schema";
import { getDb } from "@/db";
import { DRAFT_RESUME_COOKIE, isDraftFirstPayload, parentDraftPayload } from "@/lib/signup-draft";
import { getRequestViewer } from "@/lib/viewer";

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

/** Resume link. Sets a short-lived draft cookie, then continues the same sign-up. */
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{20,}$/.test(token)) return page("That link is not valid", "Ask for a new link from the sign-up page.", 404);
  const db = getDb();
  const [row] = db
    ? await db
        .select({
          audience: signupDrafts.audience,
          completedAt: signupDrafts.completedAt,
          payload: signupDrafts.payload,
        })
        .from(signupDrafts)
        .where(eq(signupDrafts.token, token))
        .limit(1)
    : [];
  if (!row || row.completedAt) {
    return page("That sign-up link is no longer active", "Start again from the sign-up page, or sign in if you already have an account.", 404);
  }
  const viewer = await getRequestViewer();
  const parentDraftFirst =
    row.audience === "parent" && isDraftFirstPayload(parentDraftPayload(row.payload));
  const destination = parentDraftFirst
    ? `/sign-up?draft=${encodeURIComponent(token)}`
    : !viewer
      ? `/sign-in?redirect_url=${encodeURIComponent(`/resume/${token}`)}`
      : row.audience === "coach"
        ? `/coach/apply?draft=${encodeURIComponent(token)}`
        : `/parent/player/new?draft=${encodeURIComponent(token)}`;
  const response = NextResponse.redirect(new URL(destination, request.url), 303);
  response.cookies.set(DRAFT_RESUME_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
