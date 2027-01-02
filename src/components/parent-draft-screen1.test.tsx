import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ParentDraftScreen1Form } from "@/components/parent-draft-screen1";
import { emptyParentDraftScreen1, withPickupSignupDefaults } from "@/lib/parent-draft-screen1";
import { PICKUP_EVENT } from "@/lib/cooperstown-pickup";

const root = process.cwd();
const liveSignup = readFileSync(path.join(root, "src/app/(private)/sign-up/[[...sign-up]]/page.tsx"), "utf8");
const previewPage = readFileSync(path.join(root, "src/app/(private)/sign-up/draft-preview/page.tsx"), "utf8");
const screen2 = readFileSync(path.join(root, "src/components/parent-signup-screen2.tsx"), "utf8");
const screen3 = readFileSync(path.join(root, "src/components/parent-signup-screen3.tsx"), "utf8");

test("Screen 1 preview renders the form first with no identity fields or sample card", () => {
  const html = renderToStaticMarkup(<ParentDraftScreen1Form openNeeds={19} />);
  for (const text of [
    "19 teams need players",
    "First 100 players list free. Only hand-approved coaches see a Player # — never a name, email, or phone.",
    "Step 1 of 3 · Free · No card",
    "First 100 players list free for Spring 2027. No card.",
    "Visible only to approved coaches. Location is county and state only. Contact stays in Player Pool messages.",
    "Age group",
    "8U",
    "17U",
    "Indiana",
    "Illinois",
    "Ohio",
    "County",
    "County and state only. No town or street address.",
    "Primary position",
    "Roster spot",
    "Fill in on weekends",
    "Both",
    "You can add extra positions and skill level on the next screen, or after the listing is live.",
    "See my player&#x27;s card →",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.includes("Sample profile"), false);
  assert.equal(html.includes("Save my place"), false);
  assert.equal(html.includes("Also plays"), false);
  assert.equal(html.includes("Not sure"), false);
  assert.equal(html.includes("Regular Player Pool listing"), false);
  assert.equal(html.includes("I am 18 or older"), false);
  assert.equal(/\b(password|photo|child.?name)\b/i.test(html), false);
  assert.equal(html.includes('type="tel"'), false);
  assert.equal(html.includes('name="phone"'), false);
  assert.match(html, /role="combobox"/);
  assert.match(html, /id="draft-county"/);
  assert.equal(html.includes("<select id=\"draft-county\""), false);
  assert.equal(/>\s*sub\s*</i.test(html), false);
  assert.equal(/pickup\/sub/i.test(html), false);
  const formAt = html.indexOf("draft-preview-form");
  const headlineAt = html.indexOf("19 teams need players");
  assert.ok(headlineAt >= 0 && formAt > headlineAt);
});

test("Cooperstown Screen 1 is four fields with 12U and July 14–20 guest prefilled", () => {
  const html = renderToStaticMarkup(
    <ParentDraftScreen1Form
      openNeeds={4}
      draft={withPickupSignupDefaults({ ...emptyParentDraftScreen1(), listing: PICKUP_EVENT })}
      onDraftChange={() => {}}
    />,
  );
  for (const text of [
    "Age",
    "12U",
    "State / County",
    "Position",
    "Availability",
    "Roster",
    "Sub",
    "Cooperstown Pickup Team July 14–20 (guest)",
    "See my player&#x27;s card →",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.includes("Also plays"), false);
  assert.equal(html.includes("Looking for"), false);
  assert.equal(html.includes("Not sure"), false);
  assert.equal(html.includes("Regular Player Pool listing"), false);
  assert.equal(html.includes("draft-chip-sub"), false);
  assert.match(html, /draft-chip is-on[^>]*>12U/);
  assert.match(html, /aria-pressed="true"[^>]*>Cooperstown Pickup Team July 14–20 \(guest\)/);
  assert.equal(/\b(password|photo|child.?name)\b/i.test(html), false);
  assert.equal(html.includes('type="tel"'), false);
  assert.equal(html.includes('name="phone"'), false);
});

test("regular Screen 1 stays the IN/IL/OH form and does not use Cooperstown prefill", () => {
  const html = renderToStaticMarkup(<ParentDraftScreen1Form openNeeds={19} freeSpots={88} />);
  assert.ok(html.includes("Age group"));
  assert.equal(html.includes("Also plays"), false);
  assert.ok(html.includes("Looking for"));
  assert.ok(html.includes("Roster spot"));
  assert.ok(html.includes("Fill in on weekends"));
  assert.ok(html.includes("Indiana"));
  assert.ok(html.includes("First 100 players list free for Spring 2027 — 88 free spots left."));
  assert.equal(html.includes("State / County"), false);
  assert.equal(html.includes("Cooperstown Pickup Team July 14–20 (guest)"), false);
  assert.equal(html.includes("Availability"), false);
});

test("live Screen 1 complete records the same funnel step through the beacon and the server action", () => {
  const flow = readFileSync(path.join(root, "src/components/parent-signup-flow.tsx"), "utf8");
  assert.match(flow, /postFunnelBeacon\("parent", "screen1_complete", "screen1"\)/);
  assert.match(flow, /markFunnelStep\("parent", "screen1_complete", "screen1"\)/);
  assert.match(flow, /event="draft_start"/);
  assert.match(flow, /event="start" step=\{PICKUP_FUNNEL_STEP\}/);
  assert.equal((flow.match(/<FunnelBeacon audience="parent" event="start"/g) ?? []).length, 1);
  assert.equal((flow.match(/<FunnelBeacon audience="parent" event="draft_start"/g) ?? []).length, 1);
  assert.match(
    flow,
    /draft\.listing === PICKUP_EVENT \? \(\s*<FunnelBeacon audience="parent" event="start" step=\{PICKUP_FUNNEL_STEP\} \/>\s*\) : \(\s*<FunnelBeacon audience="parent" event="draft_start" \/>/,
  );
});

test("live /sign-up uses the 3-step draft-first flow and the preview route redirects", () => {
  assert.match(previewPage, /redirect\("\/sign-up"\)/);
  assert.match(liveSignup, /ParentSignupFlow/);
  assert.match(liveSignup, /countOpenNeeds/);
  assert.doesNotMatch(liveSignup, /from "@clerk\/nextjs"/);
  assert.doesNotMatch(liveSignup, /SignupStepOne/);
  assert.match(screen2, /PLAYER_NUMBER_PLACEHOLDER/);
  assert.match(screen2, /SCREEN2_CTA/);
  assert.match(screen2, /freeSpotsLine/);
  assert.match(screen3, /SCREEN3_HEADLINE/);
  assert.match(screen3, /sendEmailCode/);
  assert.doesNotMatch(screen3, /sendEmailLink/);
  assert.doesNotMatch(screen3, /waitForEmailLinkVerification/);
  assert.doesNotMatch(screen3, /oauth_google|Continue with Google/);
  assert.doesNotMatch(screen3, /Already listed a player/);
  assert.match(screen2, /verifiedFreeSpots/);
  assert.match(liveSignup, /freeSeasonSpotsRemaining/);
});
