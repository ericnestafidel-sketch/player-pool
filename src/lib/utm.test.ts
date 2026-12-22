import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { NextRequest, type NextResponse } from "next/server";
import { AFFILIATE_COOKIE } from "@/lib/affiliate";
import { proxy } from "@/proxy";
import {
  UTM_COOKIE,
  UTM_COOKIE_MAX_AGE,
  attributionFromUtmTouch,
  chooseSignupAttribution,
  parseUtmTouch,
  resolveUtmTouch,
  serializeUtmTouch,
  utmColumns,
  utmTouchFromDraftAttribution,
  utmTouchFromUrl,
} from "@/lib/utm";
import { fallbackUtmTouch } from "@/lib/utm-store";
import { utmTouchFromParentDraft } from "@/lib/parent-signup-draft";
import { parseParentDraftScreen1 } from "@/lib/parent-draft-screen1";
import { parentDraftPayload } from "@/lib/signup-draft";

const NOW = new Date("2026-12-22T18:00:00.000Z");
const JAN2 =
  "https://player-pool.net/board?utm_source=fb&utm_medium=ads&utm_campaign=jan2&utm_content=parent-fill-in&utm_term=indy";

test("Jan 2 ad URLs parse source, medium, campaign, content, term, and landing page", () => {
  const touch = utmTouchFromUrl(JAN2, NOW);
  assert.equal(touch?.utm_source, "fb");
  assert.equal(touch?.utm_medium, "ads");
  assert.equal(touch?.utm_campaign, "jan2");
  assert.equal(touch?.utm_content, "parent-fill-in");
  assert.equal(touch?.utm_term, "indy");
  assert.equal(touch?.landing_page, "/board");
  assert.equal(touch?.first_touch_at, NOW.toISOString());
  assert.equal(utmTouchFromUrl("https://player-pool.net/board", NOW), null);
  assert.equal(
    utmTouchFromUrl(
      "https://player-pool.net/?utm_source=fb&utm_medium=ads&utm_campaign=jan2&utm_content=privacy-player-number&utm_term=chicago",
      NOW,
    )?.landing_page,
    "/",
  );
});

test("first-touch wins and a later campaign does not overwrite", () => {
  assert.equal(UTM_COOKIE_MAX_AGE, 60 * 60 * 24 * 60);
  const first = utmTouchFromUrl(JAN2, NOW);
  const later = utmTouchFromUrl(
    "https://player-pool.net/?utm_source=fb&utm_medium=ads&utm_campaign=jan2&utm_content=coach-short-one&utm_term=cincy",
    new Date(NOW.getTime() + 60_000),
  );
  const kept = resolveUtmTouch(first, later);
  assert.equal(kept.setCookie, false);
  assert.equal(kept.touch?.utm_content, "parent-fill-in");
  assert.equal(kept.touch?.utm_term, "indy");
  const fresh = resolveUtmTouch(null, later);
  assert.equal(fresh.setCookie, true);
  const roundTrip = parseUtmTouch(serializeUtmTouch(kept.touch!), NOW);
  assert.equal(roundTrip?.utm_content, "parent-fill-in");
  assert.equal(roundTrip?.landing_page, "/board");
});

test("expired or contact-shaped UTM values are dropped", () => {
  const touch = utmTouchFromUrl(JAN2, NOW);
  const stale = parseUtmTouch(serializeUtmTouch(touch!), new Date(NOW.getTime() + 61 * 24 * 60 * 60 * 1000));
  assert.equal(stale, null);
  assert.equal(utmTouchFromUrl("https://player-pool.net/?utm_source=parent@example.com", NOW), null);
});

test("draft and coach-apply fallbacks persist the same first-touch columns", () => {
  const draft = parseParentDraftScreen1({
    attribution: {
      utm_source: "fb",
      utm_medium: "ads",
      utm_campaign: "jan2",
      utm_content: "parent-fill-in",
      utm_term: "indy",
      landing_page: "/board",
      first_touch_at: NOW.toISOString(),
    },
  });
  const fromDraft = utmTouchFromParentDraft(draft, NOW);
  assert.equal(fromDraft?.utm_content, "parent-fill-in");
  const payload = parentDraftPayload({
    attribution: attributionFromUtmTouch(fromDraft),
  });
  assert.equal(payload.attribution.utm_term, "indy");
  assert.equal(payload.attribution.landing_page, "/board");
  const cookie = utmTouchFromUrl(JAN2, NOW);
  const chosen = chooseSignupAttribution(cookie, fromDraft);
  assert.equal(chosen?.utm_content, "parent-fill-in");
  const columns = utmColumns(chosen);
  assert.equal(columns.utmContent, "parent-fill-in");
  assert.equal(columns.utmTerm, "indy");
  assert.equal(columns.landingPage, "/board");
  const fromForm = fallbackUtmTouch({ formValue: serializeUtmTouch(fromDraft!), now: NOW });
  assert.equal(fromForm?.utm_campaign, "jan2");
  assert.equal(utmTouchFromDraftAttribution(payload.attribution, NOW)?.first_touch_at, NOW.toISOString());
});

test("signup flows copy UTM attribution onto player listings and coach records", () => {
  const signup = readFileSync(path.join(process.cwd(), "src/app/(private)/sign-up/actions.ts"), "utf8");
  const player = readFileSync(path.join(process.cwd(), "src/app/(private)/parent/player/actions.ts"), "utf8");
  const coach = readFileSync(path.join(process.cwd(), "src/lib/accounts.ts"), "utf8");
  assert.match(signup, /persistPlayerUtm/);
  assert.match(player, /persistPlayerUtm/);
  assert.match(coach, /persistCoachUtm/);
});

test("proxy stores first-touch UTMs without replacing the affiliate cookie", async () => {
  const first = (await proxy(new NextRequest(JAN2), {} as never)) as NextResponse;
  const utm = first.cookies.get(UTM_COOKIE)?.value;
  const parsed = parseUtmTouch(utm, new Date());
  assert.equal(parsed?.utm_content, "parent-fill-in");
  assert.equal(parsed?.utm_term, "indy");
  assert.equal(first.cookies.get(AFFILIATE_COOKIE)?.value, undefined);

  const affiliateUrl =
    "https://player-pool.net/?utm_source=bucket-mom&utm_medium=affiliate&utm_campaign=launch-dec13";
  const affiliate = (await proxy(new NextRequest(affiliateUrl), {} as never)) as NextResponse;
  assert.ok(affiliate.cookies.get(AFFILIATE_COOKIE)?.value);
  assert.equal(parseUtmTouch(affiliate.cookies.get(UTM_COOKIE)?.value, new Date())?.utm_medium, "affiliate");

  const later = new NextRequest(
    "https://player-pool.net/?utm_source=fb&utm_medium=ads&utm_campaign=jan2&utm_content=coach-short-one&utm_term=cincy",
  );
  later.cookies.set(UTM_COOKIE, utm ?? "");
  const kept = (await proxy(later, {} as never)) as NextResponse;
  assert.equal(kept.cookies.get(UTM_COOKIE)?.value, undefined);
});
