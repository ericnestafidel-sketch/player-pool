import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BoardStickyCta } from "@/components/board-sticky-cta";
import {
  BOARD_STICKY_UTM,
  boardStickySignupHref,
  showBoardStickyCta,
} from "@/lib/board-sticky";
import { resolveUtmTouch, utmTouchFromUrl } from "@/lib/utm";
import type { Viewer } from "@/lib/viewer";

const NOW = new Date("2027-01-02T12:00:00.000Z");

function viewer(partial: Partial<Viewer> & Pick<Viewer, "userId">): Viewer {
  return {
    role: null,
    coachStatus: null,
    signupIntent: null,
    emailVerified: true,
    ...partial,
  };
}

test("the board sticky CTA links to sign-up with internal UTM tags", () => {
  const href = boardStickySignupHref();
  assert.match(href, /^\/sign-up\?/);
  assert.match(href, /utm_source=board/);
  assert.match(href, /utm_medium=internal/);
  assert.match(href, /utm_campaign=board-sticky/);
  assert.match(href, /redirect_url=%2Fparent%2Fplayer%2Fnew/);
  assert.equal(BOARD_STICKY_UTM.utm_source, "board");
  const html = renderToStaticMarkup(<BoardStickyCta />);
  assert.ok(html.includes("List your player"));
  assert.ok(html.includes(href.replace(/&/g, "&amp;")) || html.includes(href));
  assert.equal(html.includes("List my player"), false);
});

test("an internal board CTA does not overwrite a Facebook first-touch", () => {
  const facebook = utmTouchFromUrl(
    "https://player-pool.net/board?utm_source=fb&utm_medium=ads&utm_campaign=jan2&utm_content=parent-fill-in&utm_term=indy",
    NOW,
  );
  const sticky = utmTouchFromUrl(`https://player-pool.net${boardStickySignupHref()}`, new Date(NOW.getTime() + 60_000));
  const kept = resolveUtmTouch(facebook, sticky);
  assert.equal(kept.setCookie, false);
  assert.equal(kept.touch?.utm_source, "fb");
  assert.equal(kept.touch?.utm_medium, "ads");
  assert.equal(kept.touch?.utm_campaign, "jan2");
  const organic = resolveUtmTouch(null, sticky);
  assert.equal(organic.setCookie, true);
  assert.equal(organic.touch?.utm_source, "board");
  assert.equal(organic.touch?.utm_campaign, "board-sticky");
});

test("the sticky CTA shows for plausible parents and hides for coaches and listed parents", () => {
  assert.equal(showBoardStickyCta({ viewer: null }), true);
  assert.equal(
    showBoardStickyCta({
      viewer: viewer({ userId: "coach-1", role: "coach", coachStatus: "approved" }),
    }),
    false,
  );
  assert.equal(
    showBoardStickyCta({
      viewer: viewer({ userId: "parent-1", role: "parent" }),
      parentListingCount: 1,
    }),
    false,
  );
  assert.equal(
    showBoardStickyCta({
      viewer: viewer({ userId: "parent-2", role: "parent" }),
      parentListingCount: 0,
    }),
    true,
  );
});

test("the homepage does not add a List your player CTA or an open-Needs count line", () => {
  const home = readFileSync(path.join(process.cwd(), "src/app/(public)/page.tsx"), "utf8");
  const hero = readFileSync(path.join(process.cwd(), "src/components/home-hero.tsx"), "utf8");
  const board = readFileSync(path.join(process.cwd(), "src/app/(private)/board/page.tsx"), "utf8");
  assert.equal(home.includes("List your player"), false);
  assert.equal(hero.includes("List your player"), false);
  assert.equal(home.includes("open-needs-count"), false);
  assert.equal(home.includes("openNeedsCopy"), false);
  assert.equal(hero.includes("openNeedsCopy"), false);
  assert.equal(hero.includes("hero-proof-count"), false);
  assert.match(home, /NeededSoon/);
  assert.match(home, /NeedsTicker/);
  assert.match(board, /BoardStickyCta/);
  assert.match(board, /showBoardStickyCta/);
});
