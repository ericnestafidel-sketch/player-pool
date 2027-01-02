import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FINISH_LATER_PROMPT, ParentSignupFinishLater } from "@/components/parent-signup-finish-later";
import { ParentSignupScreen2 } from "@/components/parent-signup-screen2";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { emptyParentDraftScreen1, freeSpotsLine, verifiedFreeSpots } from "@/lib/parent-draft-screen1";
import {
  PREVIEW_PRIVACY_BULLETS,
  PREVIEW_TRUST_LINE,
  PREVIEW_ZERO_NEEDS_LINE,
} from "@/lib/preview-match";
import { ParentSignupVerificationStep as VerificationOnPreview } from "@/components/parent-signup-verification-step";

const root = process.cwd();
const liveSignup = readFileSync(path.join(root, "src/app/(private)/sign-up/[[...sign-up]]/page.tsx"), "utf8");
const screen3 = readFileSync(path.join(root, "src/components/parent-signup-screen3.tsx"), "utf8");
const verifyPage = readFileSync(path.join(root, "src/components/parent-signup-verify.tsx"), "utf8");
const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");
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
  assert.match(html, /Publish/);
  assert.doesNotMatch(html, /Not ready\? Email me a link to finish later/);
  assert.ok(html.includes(PREVIEW_TRUST_LINE));
  assert.ok(html.includes(PREVIEW_ZERO_NEEDS_LINE));
  for (const bullet of PREVIEW_PRIVACY_BULLETS) assert.ok(html.includes(bullet), bullet);
  assert.match(html, /Read the full Privacy Policy/);
  assert.doesNotMatch(html, /background check/i);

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
  assert.match(flow, /freeSpots=\{freeSpots\}/);
  assert.doesNotMatch(flow, /setFreeSpots\(null\)/);
});

test("preview consent still requires both the guardian box and the review box", () => {
  const neither = renderToStaticMarkup(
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
  assert.match(neither, /I am 18 or older and this player/);
  assert.match(neither, /I reviewed these details and any highlight video/);
  assert.match(neither, /<button[^>]*disabled[^>]*>Publish/);
  assert.match(neither, /Checking both boxes confirms you are 18 or older/);
  assert.match(neither, /agree to the Terms and Privacy Policy/);
  assert.match(neither, /Read the full terms/);
  assert.match(neither, /What you are agreeing to/);

  const guardianOnly = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={{ ...screen2Draft, guardianAgreed: true, reviewAgreed: false }}
      nearbyNeeds={0}
      freeSpots={88}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(guardianOnly, /<button[^>]*disabled[^>]*>Publish/);

  const reviewOnly = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={{ ...screen2Draft, guardianAgreed: false, reviewAgreed: true }}
      nearbyNeeds={0}
      freeSpots={88}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(reviewOnly, /<button[^>]*disabled[^>]*>Publish/);

  const both = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={{ ...screen2Draft, guardianAgreed: true, reviewAgreed: true }}
      nearbyNeeds={0}
      freeSpots={88}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(both, />Publish</);
  assert.doesNotMatch(both, /<button[^>]*disabled[^>]*>Publish/);
  const flow = readFileSync(path.join(root, "src/components/parent-signup-flow.tsx"), "utf8");
  assert.match(flow, /if \(!draft\.guardianAgreed\)/);
  assert.match(flow, /if \(!draft\.reviewAgreed\)/);
});

test("Screen 2 keeps optional extra positions and skill level off the first screen", () => {
  const html = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={screen2Draft}
      nearbyNeeds={0}
      freeSpots={88}
      onDraftChange={() => {}}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(html, /Optional: extra positions and skill level/);
  assert.match(html, /Also plays/);
  assert.match(html, /Not sure/);
});

const verificationActions = {
  onResend: () => {},
  onChangeEmail: () => {},
};

test("Verify and publish enables for a complete 6-digit code and stays off until then", () => {
  const empty = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(empty, /Verify and publish/);
  assert.match(empty, /<button[^>]*disabled[^>]*>Verify and publish/);

  const partial = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="50109"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(partial, /<button[^>]*disabled[^>]*>Verify and publish/);

  const ready = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="501096"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(ready, /Verify and publish/);
  assert.doesNotMatch(ready, /<button[^>]*disabled[^>]*>Verify and publish/);

  const pasted = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code="501 096"
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.doesNotMatch(pasted, /<button[^>]*disabled[^>]*>Verify and publish/);
});

test("verification step offers resend, change email, and spam-folder help", () => {
  const html = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(html, /Enter the 6-digit code from your email/);
  assert.match(html, /check your spam or promotions folder/);
  assert.match(html, /Resend code/);
  assert.match(html, /Change email/);
  assert.doesNotMatch(html, /magic link/i);

  const cooling = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      resendSentAt={1_000}
      now={1_000}
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(cooling, /Resend code in 30s/);
  assert.match(cooling, /<button[^>]*disabled[^>]*>Resend code in 30s/);

  const resent = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      resent
      onCodeChange={() => {}}
      onVerify={() => {}}
      {...verificationActions}
    />,
  );
  assert.match(resent, /We sent a new code/);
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

test("Screen 3 sends only a 6-digit email code and keeps the saved draft on change email", () => {
  assert.match(screen3, /sendEmailCode/);
  assert.match(screen3, /verifyEmailCode/);
  assert.doesNotMatch(screen3, /sendEmailLink/);
  assert.doesNotMatch(screen3, /waitForEmailLinkVerification/);
  assert.match(screen3, /Email me a code/);
  assert.match(screen3, /6-digit verification code/);
  assert.match(screen3, /No password required/);
  assert.match(screen3, /saveParentSignupEmailDraft/);
  assert.match(screen3, /rescueOptIn: draft\.rescueOptIn/);
  assert.match(screen3, /function changeEmail/);
  assert.match(screen3, /onChangeEmail=\{changeEmail\}/);
  assert.doesNotMatch(screen3, /clearParentDraftScreen1/);
  assert.doesNotMatch(screen3, /magic link/i);
  assert.doesNotMatch(screen3, /oauth_google|Continue with Google/);
});

test("sign-up verify handles leftover Clerk email links and never loops on a magic-link prompt", () => {
  assert.match(verifyPage, /handleEmailLinkVerification/);
  assert.match(verifyPage, /parentSignupResumeHref/);
  assert.match(verifyPage, /Back to sign-up to enter a fresh code/);
  assert.doesNotMatch(verifyPage, /Open the magic link/);
  assert.doesNotMatch(verifyPage, /magic link/i);
});

test("preview keeps the Player # card visible when the 6-digit code is entered inline", () => {
  const html = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={{ ...screen2Draft, guardianAgreed: true, reviewAgreed: true, step: 3 }}
      nearbyNeeds={3}
      freeSpots={88}
      showPublish={false}
      emailStep={
        <VerificationOnPreview
          code=""
          verifying={false}
          onCodeChange={() => {}}
          onVerify={() => {}}
          onResend={() => {}}
          onChangeEmail={() => {}}
        />
      }
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(html, /Player #___/);
  assert.match(html, /3 teams near you are looking for a 12U shortstop/);
  assert.match(html, /Enter the 6-digit code from your email/);
  assert.match(html, /Verify and publish/);
  assert.match(html, /Resend code/);
  assert.match(html, /Change email/);
  assert.doesNotMatch(html, />Publish</);
});

test("Cooperstown preview still comes before the email code, and regular Screen 2 is unchanged", () => {
  const pickupDraft = {
    ...emptyParentDraftScreen1(),
    listing: "cooperstown-july14" as const,
    ageGroup: "12U",
    state: "CA",
    county: "Los Angeles",
    primaryPosition: "Pitcher",
    lookingFor: "guest" as const,
    step: 2 as const,
  };
  const html = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={pickupDraft}
      nearbyNeeds={0}
      pickupSpots={6}
      freeSpots={88}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(html, /Player #___/);
  assert.match(html, /Cooperstown Pickup Team July 14-20/);
  assert.match(html, /Cooperstown Pickup Team July 14–20 \(guest\)/);
  assert.match(html, /6 Cooperstown pickup spots are open/);
  assert.match(html, /Publish/);
  const previewAt = flow.indexOf("draft.step === 2");
  const emailAt = flow.indexOf("draft.step === 3");
  assert.ok(previewAt >= 0 && emailAt > previewAt);
  assert.match(flow, /ParentSignupScreen2/);
  assert.match(flow, /ParentSignupScreen3/);
  assert.match(flow, /embedded/);
  assert.match(flow, /preview_view/);
  assert.match(flow, /draft.step === 2 \|\| draft.step === 3/);
  assert.doesNotMatch(screen3, /oauth_google|Continue with Google|Continue with Apple/);
});

test("preview keeps Publish dominant and offers an optional finish-later email", () => {
  const beforeGuardian = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={screen2Draft}
      nearbyNeeds={3}
      freeSpots={88}
      finishLater={<ParentSignupFinishLater draft={screen2Draft} onSaved={() => {}} />}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.equal(beforeGuardian.includes(FINISH_LATER_PROMPT), false);
  assert.doesNotMatch(beforeGuardian, /Parent email/);

  const html = renderToStaticMarkup(
    <ParentSignupScreen2
      draft={{ ...screen2Draft, guardianAgreed: true, reviewAgreed: true }}
      nearbyNeeds={3}
      freeSpots={88}
      finishLater={<ParentSignupFinishLater draft={screen2Draft} onSaved={() => {}} />}
      onEdit={() => {}}
      onGuardian={() => {}}
      onReview={() => {}}
      onContinue={() => {}}
    />,
  );
  assert.match(html, /Publish/);
  assert.match(html, /draft-preview-publish/);
  assert.ok(html.includes(FINISH_LATER_PROMPT));
  assert.match(html, /Email me the link/);
  assert.match(html, /Parent email/);
  assert.match(html, /does not publish|stays unpublished/);
  const publishAt = html.indexOf("draft-preview-publish");
  const finishAt = html.indexOf(FINISH_LATER_PROMPT);
  assert.ok(finishAt >= 0 && publishAt > finishAt);
  assert.match(flow, /ParentSignupFinishLater/);
  assert.match(flow, /draft.step === 2/);
  const finishLater = readFileSync(path.join(root, "src/components/parent-signup-finish-later.tsx"), "utf8");
  assert.match(finishLater, /requestParentDraftFinishLaterLink/);
  const actions = readFileSync(path.join(root, "src/app/(private)/sign-up/actions.ts"), "utf8");
  assert.match(actions, /requestParentDraftFinishLaterLink/);
  assert.match(actions, /sendRequestedParentDraftResume/);
  assert.match(actions, /finish_later_requested/);
  assert.match(actions, /finish-later:ip:/);
  assert.match(actions, /sendResumeEmail: false/);
  const store = readFileSync(path.join(root, "src/lib/draft-store.ts"), "utf8");
  assert.match(store, /canSendRequestedDraftResume/);
  assert.match(store, /draftFinishLaterCopy/);
  assert.match(store, /resumeSentAt: now/);
  const admin = readFileSync(path.join(root, "src/app/(private)/admin/funnel/page.tsx"), "utf8");
  assert.match(admin, /Finish-later email requests/);
  assert.match(admin, /countFinishLaterRequests/);
});

test("privacy and terms describe parent sign-up as a 6-digit email code", () => {
  assert.match(privacy, /6-digit verification code/);
  assert.match(terms, /6-digit email verification code/);
  assert.doesNotMatch(privacy, /magic link/i);
  assert.doesNotMatch(terms, /magic link/i);
  assert.match(privacy, /Parent sign-up does not offer Google/);
  assert.match(terms, /does not offer Google/);
  assert.match(privacy, /Your Player Pool listing is almost done/);
  assert.match(privacy, /Your Player Pool listing link/);
  assert.match(privacy, /Email me a link to finish later/);
  assert.match(privacy, /finish-later email requests/);
  assert.match(privacy, /notifications@player-pool.net/);
  assert.match(privacy, /does not include a child's name, birth year, team, town/);
  assert.match(privacy, /\*\*14 days\*\*/);
  assert.match(terms, /signed link expires in 7 days/);
  assert.match(terms, /email a link to finish later/);
  assert.match(terms, /do not send a later automatic reminder/);
  assert.doesNotMatch(privacy, /lawyer reviewed|attorney reviewed/i);
  assert.doesNotMatch(terms, /lawyer reviewed|attorney reviewed/i);
});
