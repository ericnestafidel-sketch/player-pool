import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ParentSignupScreen2 } from "@/components/parent-signup-screen2";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { emptyParentDraftScreen1, freeSpotsLine, verifiedFreeSpots } from "@/lib/parent-draft-screen1";

const root = process.cwd();
const liveSignup = readFileSync(path.join(root, "src/app/(private)/sign-up/[[...sign-up]]/page.tsx"), "utf8");
const screen3 = readFileSync(path.join(root, "src/components/parent-signup-screen3.tsx"), "utf8");
const flow = readFileSync(path.join(root, "src/components/parent-signup-flow.tsx"), "utf8");

const screen2Draft = {
  ...emptyParentDraftScreen1(),
  ageGroup: "12U",
  state: "IN",
  county: "Hamilton",
  primaryPosition: "Shortstop",
  lookingFor: "both" as const,
  step: 2 as const,
};

test("Screen 2 renders the live free-spot count and never treats unknown as 0", () => {
  const html = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={screen2Draft}
      nearbyNeeds={0}
      freeSpots={88}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.ok(html.includes(freeSpotsLine(88)));
  assert.match(html, /I reviewed these details and any highlight video/);
  assert.match(html, /disabled/);
  assert.equal(html.includes("0 free spots left"), false);

  const unknown = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={screen2Draft}
      nearbyNeeds={null}
      freeSpots={null}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.equal(unknown.includes("free spots left"), false);
  assert.equal(unknown.includes("0 free spots left"), false);
  assert.equal(verifiedFreeSpots(null), null);
  assert.equal(verifiedFreeSpots(0), 0);
});

test("live /sign-up loads the verified free-spot count on the server for Screen 2", () => {
  assert.match(liveSignup, /freeSeasonSpotsRemaining/);
  assert.match(liveSignup, /initialFreeSpots=\{initialFreeSpots\}/);
  assert.match(flow, /verifiedFreeSpots\(initialFreeSpots\)/);
  assert.match(flow, /verifiedFreeSpots\(preview\.freeSpots\)/);
  assert.doesNotMatch(flow, /setFreeSpots\(null\)/);
});

test("Verify and publish enables for a complete 6-digit code and stays off until then", () => {
  const empty = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
    />,
  );
  assert.match(empty, /Verify and publish/);
  assert.match(empty, /disabled/);

  const partial = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="50109"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
    />,
  );
  assert.match(partial, /disabled/);

  const ready = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="501096"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
    />,
  );
  assert.match(ready, /Verify and publish/);
  assert.doesNotMatch(ready, /<button[^>]*disabled/);

  const pasted = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="501 096"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
    />,
  );
  assert.doesNotMatch(pasted, /<button[^>]*disabled/);
});

test("Screen 3 does not disable Verify and publish from Clerk fetchStatus", () => {
  const verificationStep = readFileSync(
    path.join(root, "src/components/parent-signup-verification-step.tsx"),
    "utf8",
  );
  assert.match(screen3, /normalizeSignupVerificationCode/);
  assert.match(verificationStep, /autoComplete="one-time-code"/);
  assert.match(screen3, /id="clerk-captcha"/);
  assert.match(screen3, /signUp\.reset\(\)/);
  assert.doesNotMatch(screen3, /fetchStatus/);
  assert.doesNotMatch(screen3, /disabled=\{busy\}/);
});
