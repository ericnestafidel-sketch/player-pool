import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { CoachesSignupCtas } from "@/components/coaches-signup-ctas";
import { coachApplyHref, legacyCoachSignupDestination } from "@/lib/coach-apply-path";
import {
  metroAlreadyOpenHref,
  metroIsAlreadyOpen,
  metroRequestCountsTowardThreshold,
  normalizeMetroRequest,
  publicMetroCounts,
} from "@/lib/metro-request";
import { proxy } from "@/proxy";

const coachesPage = readFileSync(path.join(process.cwd(), "src/app/(public)/coaches/page.tsx"), "utf8");
const coachesCtas = readFileSync(path.join(process.cwd(), "src/components/coaches-signup-ctas.tsx"), "utf8");
const metroAction = readFileSync(path.join(process.cwd(), "src/app/request-metro-actions.ts"), "utf8");

test("the coaches hero puts Create free coach account above the board, pointing at /coach/apply", () => {
  const html = renderToStaticMarkup(<CoachesSignupCtas />);
  assert.match(html, /Create free coach account/);
  assert.match(html, /href="\/coach\/apply"/);
  assert.match(html, /View the board/);
  assert.ok(html.indexOf("Create free coach account") < html.indexOf("View the board"));
  const ctaAt = coachesPage.indexOf("<CoachesSignupCtas");
  const boardAt = coachesPage.indexOf("Coach Needs Board");
  const repeatAt = coachesPage.indexOf("<CoachesSignupCtas repeat");
  assert.ok(ctaAt >= 0 && boardAt > ctaAt);
  assert.ok(repeatAt > boardAt);
  assert.doesNotMatch(coachesPage, /RequestMetroSection|\/request-metro|Request your metro/);
  assert.match(coachesCtas, /Create free coach account/);
  assert.match(coachesCtas, /postFunnelBeacon/);
  assert.match(coachesCtas, /coaches_cta_click/);
});

test("an in-state metro submit is not counted and sends the coach to signup", () => {
  const row = normalizeMetroRequest({
    email: "coach@example.com",
    metro: "Evansville, IN",
    role: "coach",
  });
  assert.ok(row);
  assert.equal(metroIsAlreadyOpen(row.metro), true);
  assert.equal(metroRequestCountsTowardThreshold(row), false);
  assert.equal(metroAlreadyOpenHref("coach", "IN"), "/coach/apply?open=IN");
  assert.equal(metroAlreadyOpenHref("parent", "IN"), "/sign-up?open=IN");
  assert.deepEqual(publicMetroCounts([{ ...row, misrouted: false }]), []);
  assert.match(metroAction, /metroIsAlreadyOpen/);
  assert.match(metroAction, /metroAlreadyOpenHref/);
  assert.ok(metroAction.indexOf("metroIsAlreadyOpen") < metroAction.indexOf("saveMetroRequest"));
});

test("an out-of-state metro stays a counted waitlist request", () => {
  const row = normalizeMetroRequest({
    email: "coach@example.com",
    metro: "Louisville, KY",
    role: "coach",
  });
  assert.ok(row);
  assert.equal(metroIsAlreadyOpen(row.metro), false);
  assert.equal(metroRequestCountsTowardThreshold(row), true);
  assert.deepEqual(publicMetroCounts([row]), [{ metro: "Louisville, KY", coaches: 1, parents: 0 }]);
  assert.match(metroAction, /sendMetroConfirmation/);
});

test("legacy coach signup URLs keep UTM, ref, and pickup on /coach/apply", async () => {
  assert.equal(
    legacyCoachSignupDestination("/coach/sign-up", "utm_source=fb&utm_medium=paid&ref=pg&pickup=michael"),
    "/coach/apply?utm_source=fb&utm_medium=paid&ref=pg&pickup=michael",
  );
  assert.equal(
    coachApplyHref({ utm_source: "fb", utm_campaign: "launch", ref: "seo" }),
    "/coach/apply?utm_source=fb&utm_campaign=launch&ref=seo",
  );
  const response = await proxy(
    new NextRequest("https://player-pool.net/coach/sign-up?utm_source=messenger&utm_medium=dm&ref=pg&pickup=michael"),
    {} as never,
  );
  assert.equal(response?.status, 307);
  const location = response?.headers.get("location") ?? "";
  assert.match(location, /\/coach\/apply\?/);
  assert.match(location, /utm_source=messenger/);
  assert.match(location, /utm_medium=dm/);
  assert.match(location, /ref=pg/);
  assert.match(location, /pickup=michael/);
  const signup = await proxy(
    new NextRequest("https://player-pool.net/coach/signup?utm_source=flyer&invite=1"),
    {} as never,
  );
  const signupLocation = signup?.headers.get("location") ?? "";
  assert.match(signupLocation, /\/coach\/apply\?/);
  assert.match(signupLocation, /utm_source=flyer/);
  assert.match(signupLocation, /invite=1/);
  const leftover = await proxy(
    new NextRequest("https://player-pool.net/coach/sign-up/verify-email-address?utm_source=fb"),
    {} as never,
  );
  const leftoverLocation = leftover?.headers.get("location") ?? "";
  assert.match(leftoverLocation, /\/coach\/apply\?/);
  assert.match(leftoverLocation, /utm_source=fb/);
  assert.doesNotMatch(leftoverLocation, /verify-email-address/);
});
