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
    "List your player free. No name or contact info is ever shown — coaches see a Player #.",
    "Step 1 of 3 · Free · No card",
    "Age group",
    "8U",
    "17U",
    "Indiana",
    "Illinois",
    "Ohio",
    "County",
    "Primary position",
    "Also plays",
    "Skip",
    "Roster spot",
    "Fill in on weekends",
    "Both",
    "Not sure",
    "See my player&#x27;s card →",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.includes("Sample profile"), false);
  assert.equal(html.includes("Save my place"), false);
  assert.equal(/\b(email|password|phone|photo|child.?name)\b/i.test(html), false);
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
  assert.equal(/\b(email|password|phone|photo|child.?name)\b/i.test(html), false);
});

test("regular Screen 1 stays the IN/IL/OH form and does not use Cooperstown prefill", () => {
  const html = renderToStaticMarkup(<ParentDraftScreen1Form openNeeds={19} />);
  assert.ok(html.includes("Age group"));
  assert.ok(html.includes("Also plays"));
  assert.ok(html.includes("Looking for"));
  assert.ok(html.includes("Roster spot"));
  assert.ok(html.includes("Fill in on weekends"));
  assert.ok(html.includes("Indiana"));
  assert.equal(html.includes("State / County"), false);
  assert.equal(html.includes("Cooperstown Pickup Team July 14–20 (guest)"), false);
  assert.equal(html.includes("Availability"), false);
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
