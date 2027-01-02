import { withRedirect } from "@/lib/redirects";
import type { Viewer } from "@/lib/viewer";

/** Internal board CTA tags. First-touch `pp_utm` keeps an earlier ad or affiliate visit. */
export const BOARD_STICKY_UTM = {
  utm_source: "board",
  utm_medium: "internal",
  utm_campaign: "board-sticky",
} as const;

export const BOARD_STICKY_DISMISS_KEY = "pp_board_sticky_dismissed";

export function boardStickySignupHref(): string {
  const params = new URLSearchParams(BOARD_STICKY_UTM);
  return withRedirect(`/sign-up?${params.toString()}`, "/parent/player/new");
}

/**
 * Show the sticky parent CTA on /board for signed-out visitors and for parents
 * who do not already have a listing. Hide it for approved coaches, other coaches,
 * and admins.
 */
export function showBoardStickyCta(input: {
  viewer: Viewer | null;
  parentListingCount?: number;
}): boolean {
  const viewer = input.viewer;
  if (!viewer) return true;
  if (viewer.role === "admin") return false;
  if (viewer.role === "coach") return false;
  if (viewer.signupIntent === "coach" && viewer.role !== "parent") return false;
  if (viewer.role === "parent") return (input.parentListingCount ?? 0) === 0;
  return true;
}
