import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  COACH_INVITE_COOKIE,
  REFERRAL_WINDOW_MS,
  parseInviteCookie,
  parseInviteRef,
  resolveInviteTouch,
  serializeInviteCookie,
} from "@/lib/referral-rules";
import { resolveViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const incoming = parseInviteRef(url.searchParams.get("ref"));
  const now = new Date();
  const store = await cookies();
  const existing = parseInviteCookie(store.get(COACH_INVITE_COOKIE)?.value, now);
  const touch = resolveInviteTouch({ existing, incomingCode: incoming, now });
  let alreadyCoach = false;
  try {
    const session = await auth();
    if (session.userId) {
      const viewer = await resolveViewer(session.userId);
      alreadyCoach = viewer.role === "coach";
    }
  } catch {
    alreadyCoach = false;
  }
  const destination = new URL(alreadyCoach ? "/join/already" : "/coach/signup", url.origin);
  if (!alreadyCoach) destination.searchParams.set("invite", "1");
  const response = NextResponse.redirect(destination);
  if (touch.setCookie && touch.cookie) {
    response.cookies.set(COACH_INVITE_COOKIE, serializeInviteCookie(touch.cookie), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(REFERRAL_WINDOW_MS / 1000),
    });
  }
  return response;
}
