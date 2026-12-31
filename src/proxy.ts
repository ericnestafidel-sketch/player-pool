import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { canEditPlayer, canReadPlayer, isPlayerId } from "@/lib/player-access";
import {
  AFFILIATE_COOKIE,
  AFFILIATE_COOKIE_MAX_AGE,
  affiliateTouchFromSearch,
  parseAffiliateCookie,
  resolveAffiliateTouch,
  serializeAffiliateCookie,
} from "@/lib/affiliate";
import { FUNNEL_COOKIE, FUNNEL_COOKIE_MAX_AGE, isFunnelSessionKey } from "@/lib/funnel";
import {
  UTM_COOKIE,
  UTM_COOKIE_MAX_AGE,
  parseUtmTouch,
  resolveUtmTouch,
  serializeUtmTouch,
  utmTouchFromSearch,
} from "@/lib/utm";
import {
  normalizeSignupSource,
  SIGNUP_SOURCE_COOKIE,
  SOURCE_COOKIE_MAX_AGE,
} from "@/lib/signup-source";
import { PICKUP_INVITE_COOKIE, isPickupInvite } from "@/lib/cooperstown-pickup";
import { clerkConfigured, clerkSaysAdmin, resolveViewer, type Viewer } from "@/lib/viewer";
import { coachExtendPath } from "@/lib/redirects";
import { pathRequiresVerifiedEmail, VERIFY_EMAIL_PATH } from "@/lib/verified-email";

const isCoachSearch = createRouteMatcher(["/coach/search(.*)"]);
const isCoachMessages = createRouteMatcher(["/coach/messages(.*)"]);
const isPlayerRead = createRouteMatcher(["/players(.*)", "/api/players(.*)"]);
const isPlayerEdit = createRouteMatcher(["/parent/player(.*)"]);
const isParent = createRouteMatcher(["/parent(.*)"]);
const isAdmin = createRouteMatcher(["/admin(.*)"]);
const isBoard = createRouteMatcher(["/board(.*)"]);
/** The Needs Board list is public. Need detail, posting, and applying (/board/...) stay behind sign-in. */
function isPublicBoardList(request: NextRequest): boolean {
  return request.nextUrl.pathname.replace(/\/+$/, "") === "/board";
}
const isCoachArea = createRouteMatcher(["/coach/profile(.*)", "/coach/pending(.*)", "/continue(.*)"]);
const isPrivate = createRouteMatcher([
  "/parent(.*)",
  // "/coach(.*)" also matches /coaches, the public coach landing page.
  "/coach",
  "/coach/(.*)",
  "/admin(.*)",
  "/players(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/continue(.*)",
  "/access-denied(.*)",
  "/api(.*)",
  "/board(.*)",
  "/unsubscribe(.*)",
  "/verify-email(.*)",
  "/resume(.*)",
  "/resume-draft(.*)",
  "/draft/delete(.*)",
  "/need-check(.*)",
  "/contact-nudge(.*)",
  "/search-alert-unsubscribe(.*)",
  "/news-unsubscribe(.*)",
]);
const isPublic = createRouteMatcher([
  "/",
  "/pricing(.*)",
  "/privacy(.*)",
  "/terms(.*)",
  "/conduct(.*)",
  "/code-of-conduct(.*)",
  "/coaches(.*)",
  "/request-metro",
  "/request-metro/(.*)",
  "/contact",
  "/contact/(.*)",
  "/indianapolis-12u(.*)",
  "/chicago-12u(.*)",
  "/cincinnati-12u(.*)",
  "/guest-players(.*)",
  "/pickup(.*)",
]);

function stamp(response: NextResponse, request: NextRequest) {
  // /board is indexable. Need detail, posting, and applying stay noindex.
  if (isPublic(request) || isPublicBoardList(request) || !isPrivate(request)) return response;
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function redirectTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return stamp(NextResponse.redirect(url), request);
}

/** /coach/signup and /coach/sign-up open the short application. Query tags such as utm, ref, and pickup stay. */
function redirectCoachApply(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  const rest = path.startsWith("/coach/sign-up/") ? path.slice("/coach/sign-up/".length) : "";
  const url = request.nextUrl.clone();
  url.pathname = rest === "sso-callback" ? "/coach/apply/sso-callback" : "/coach/apply";
  return stamp(NextResponse.redirect(url), request);
}

function isNewPlayer(request: NextRequest): boolean {
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  return path === "/parent/player/new";
}

function playerIdFrom(request: NextRequest): string | null {
  const parts = request.nextUrl.pathname.split("/").filter(Boolean);
  const id = parts.at(-1) ?? "";
  return isPlayerId(id) ? id : null;
}

async function gatePlayer(
  request: NextRequest,
  viewer: Viewer,
  mode: "read" | "edit",
) {
  const id = playerIdFrom(request);
  if (!id) return redirectTo(request, "/access-denied");
  let allowed = false;
  try {
    allowed = mode === "edit" ? await canEditPlayer(viewer, id) : await canReadPlayer(viewer, id);
  } catch {
    return redirectTo(request, "/access-denied");
  }
  if (allowed) return stamp(NextResponse.next(), request);
  if (viewer.role === "coach" && viewer.coachStatus !== "approved") {
    return redirectTo(request, "/coach/pending");
  }
  return redirectTo(request, "/access-denied");
}

async function authorize(request: NextRequest, userId: string | null) {
  if (isPublic(request)) return stamp(NextResponse.next(), request);
  // Defense in depth: a signed-in user needs a verified primary email for the signed-in areas.
  // Covers page loads and server actions posted to those paths. Fails closed if Clerk is unreachable.
  if (userId && pathRequiresVerifiedEmail(request.nextUrl.pathname)) {
    let verified = false;
    try {
      verified = (await resolveViewer(userId)).emailVerified;
    } catch {
      verified = false;
    }
    if (!verified) return redirectTo(request, VERIFY_EMAIL_PATH);
  }
  const needsSession =
    isCoachSearch(request) ||
    isCoachMessages(request) ||
    isPlayerRead(request) ||
    isPlayerEdit(request) ||
    isParent(request) ||
    isAdmin(request) ||
    isCoachArea(request) ||
    isBoard(request);
  if (!userId) {
    if (isPublicBoardList(request)) return stamp(NextResponse.next(), request);
    if (needsSession) {
      const extendPath = coachExtendPath(request.nextUrl.pathname);
      if (extendPath) {
        const url = request.nextUrl.clone();
        url.pathname = "/sign-in";
        url.search = `redirect_url=${encodeURIComponent(extendPath)}`;
        return stamp(NextResponse.redirect(url), request);
      }
      return redirectTo(request, "/sign-in");
    }
    return stamp(NextResponse.next(), request);
  }

  let viewer: Viewer;
  try {
    viewer = await resolveViewer(userId);
  } catch {
    if (needsSession) return redirectTo(request, "/access-denied");
    return stamp(NextResponse.next(), request);
  }

  if (isAdmin(request)) {
    if (viewer.role === "admin" || (await clerkSaysAdmin(userId))) {
      return stamp(NextResponse.next(), request);
    }
    return redirectTo(request, "/");
  }

  if (isCoachSearch(request)) {
    if (viewer.role === "admin") return stamp(NextResponse.next(), request);
    if (viewer.role === "coach" && viewer.coachStatus === "approved") {
      return stamp(NextResponse.next(), request);
    }
    if (viewer.role === "coach") return redirectTo(request, "/coach/pending");
    return redirectTo(request, "/access-denied");
  }

  if (isCoachMessages(request)) {
    if (viewer.role === "coach" && viewer.coachStatus === "approved") {
      return stamp(NextResponse.next(), request);
    }
    if (viewer.role === "coach") return redirectTo(request, "/coach/pending");
    return redirectTo(request, "/access-denied");
  }

  if (isNewPlayer(request)) {
    if (viewer.role === "parent" || viewer.role === "admin" || viewer.role === null) {
      if (viewer.role === null && viewer.signupIntent === "coach") {
        return redirectTo(request, "/coach/apply");
      }
      return stamp(NextResponse.next(), request);
    }
    return redirectTo(
      request,
      viewer.coachStatus === "approved" ? "/coach/search" : "/coach/pending",
    );
  }

  if (isPlayerRead(request)) return gatePlayer(request, viewer, "read");
  if (isPlayerEdit(request)) return gatePlayer(request, viewer, "edit");

  if (isParent(request)) {
    if (viewer.role === "parent" || viewer.role === "admin" || viewer.role === null) {
      if (viewer.role === null && viewer.signupIntent === "coach") {
        return redirectTo(request, "/coach/apply");
      }
      return stamp(NextResponse.next(), request);
    }
    return redirectTo(request, viewer.coachStatus === "approved" ? "/coach/search" : "/coach/pending");
  }

  if (isBoard(request)) {
    return stamp(NextResponse.next(), request);
  }

  if (isCoachArea(request)) return stamp(NextResponse.next(), request);
  return stamp(NextResponse.next(), request);
}

const withClerk = clerkMiddleware(async (auth, request) => {
  const { userId } = await auth();
  return authorize(request, userId);
});

/**
 * Next.js 16 proxy (the file previously called middleware).
 * Player routes fail closed: an approved coach, or the parent who owns the profile.
 */
/** Remember an allowlisted ?ref= source (for example ?ref=pg) in a first-party cookie through sign-up. */
function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

function rememberSignupSource<T>(response: T, request: NextRequest): T {
  if (!(response instanceof NextResponse)) return response;
  const source = normalizeSignupSource(request.nextUrl.searchParams.get("ref"));
  if (!source) return response;
  response.cookies.set(SIGNUP_SOURCE_COOKIE, source, cookieOptions(SOURCE_COOKIE_MAX_AGE));
  return response;
}

/** Remember /coach/apply?pickup=michael through Clerk account creation. */
function rememberPickupInvite<T>(response: T, request: NextRequest): T {
  if (!(response instanceof NextResponse)) return response;
  if (!request.nextUrl.pathname.startsWith("/coach/apply")) return response;
  if (!isPickupInvite(request.nextUrl.searchParams.get("pickup"))) return response;
  response.cookies.set(PICKUP_INVITE_COOKIE, "michael", cookieOptions(SOURCE_COOKIE_MAX_AGE));
  return response;
}

function utmCookieOptions() {
  return {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: UTM_COOKIE_MAX_AGE,
  };
}

/** First campaign touch wins. Independent of the 90-day affiliate cookie. */
function rememberUtm<T>(response: T, request: NextRequest): T {
  if (!(response instanceof NextResponse)) return response;
  const existing = parseUtmTouch(request.cookies.get(UTM_COOKIE)?.value);
  const incoming = utmTouchFromSearch(
    request.nextUrl.searchParams,
    new Date(),
    request.nextUrl.pathname || "/",
  );
  const next = resolveUtmTouch(existing, incoming);
  if (!next.setCookie || !next.touch) return response;
  response.cookies.set(UTM_COOKIE, serializeUtmTouch(next.touch), utmCookieOptions());
  return response;
}

/** First affiliate link wins. A later affiliate link does not overwrite the cookie. */
function rememberAffiliate<T>(response: T, request: NextRequest): T {
  if (!(response instanceof NextResponse)) return response;
  const existing = parseAffiliateCookie(request.cookies.get(AFFILIATE_COOKIE)?.value);
  const incoming = affiliateTouchFromSearch(request.nextUrl.searchParams, new Date());
  const next = resolveAffiliateTouch(existing, incoming);
  if (!next.setCookie || !next.cookie) return response;
  response.cookies.set(AFFILIATE_COOKIE, serializeAffiliateCookie(next.cookie), cookieOptions(AFFILIATE_COOKIE_MAX_AGE));
  return response;
}

const FUNNEL_START_PATHS = ["/sign-up", "/coach/apply", "/parent/player/new", "/coaches", "/request-metro", "/board"];

function rememberFunnelSession<T>(response: T, request: NextRequest): T {
  if (!(response instanceof NextResponse)) return response;
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  const onFunnel = FUNNEL_START_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  if (!onFunnel) return response;
  if (isFunnelSessionKey(request.cookies.get(FUNNEL_COOKIE)?.value)) return response;
  response.cookies.set(FUNNEL_COOKIE, crypto.randomUUID(), cookieOptions(FUNNEL_COOKIE_MAX_AGE));
  return response;
}

function rememberVisits<T>(response: T, request: NextRequest): T {
  return rememberFunnelSession(
    rememberPickupInvite(
      rememberUtm(rememberAffiliate(rememberSignupSource(response, request), request), request),
      request,
    ),
    request,
  );
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  if (
    path === "/api/stripe/webhook" ||
    path === "/api/webhooks/clerk" ||
    path === "/api/webhooks/resend" ||
    path === "/api/cron/season-expire" ||
    path === "/api/cron/coach-welcome" ||
    path.startsWith("/api/admin/")
  ) {
    return rememberVisits(stamp(NextResponse.next(), request), request);
  }
  if (path === "/code-of-conduct") {
    return rememberVisits(redirectTo(request, "/conduct"), request);
  }
  if (path === "/coach/signup" || path === "/coach/sign-up" || path.startsWith("/coach/sign-up/")) {
    return rememberVisits(redirectCoachApply(request), request);
  }
  if (!clerkConfigured()) {
    if (isPublic(request) || isPublicBoardList(request)) {
      return rememberVisits(stamp(NextResponse.next(), request), request);
    }
    const locked =
      isCoachSearch(request) ||
      isCoachMessages(request) ||
      isPlayerRead(request) ||
      isPlayerEdit(request) ||
      isParent(request) ||
      isAdmin(request) ||
      isCoachArea(request) ||
      isBoard(request);
    if (locked) return rememberVisits(redirectTo(request, "/sign-in"), request);
    return rememberVisits(stamp(NextResponse.next(), request), request);
  }
  const response = await withClerk(request, event);
  return rememberVisits(response, request);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
