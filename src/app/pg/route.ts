import { NextResponse, type NextRequest } from "next/server";
import {
  SIGNUP_SOURCE_COOKIE,
  SOURCE_COOKIE_MAX_AGE,
} from "@/lib/signup-source";


/** Perfect Game QR / link target. Remembers the source in a first-party cookie, then opens parent sign-up. */
export function GET(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/sign-up";
  url.search = "";
  url.searchParams.set("ref", "pg");
  const response = NextResponse.redirect(url, 307);
  response.cookies.set(SIGNUP_SOURCE_COOKIE, "pg", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SOURCE_COOKIE_MAX_AGE,
  });
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
