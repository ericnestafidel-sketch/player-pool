import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CoachHowApplyingWorks } from "@/components/coach-how-applying-works";
import { HowApplyingWorks } from "@/components/how-applying-works";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { coachApplyHref, coachApplySsoCallbackHref, legacyCoachSignupDestination } from "@/lib/coach-apply-path";
import {
  COACH_SIGNUP_CODE_HELP,
  COACH_SIGNUP_CODE_STAY,
  COACH_TEAM_WEBSITE_OPTIONAL,
} from "@/lib/coach-signup-code";
import { COACH_APPROVAL_WORDING } from "@/lib/coach-approval-copy";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("coach apply uses a same-page 6-digit email code and keeps Continue with Google", () => {
  const apply = read("src/app/(private)/coach/apply/[[...apply]]/page.tsx");
  const form = read("src/components/coach-signup-account.tsx");
  const callback = read("src/components/coach-signup-sso-callback.tsx");
  assert.match(apply, /CoachSignupAccount/);
  assert.doesNotMatch(apply, /from "@clerk\/nextjs"/);
  assert.doesNotMatch(apply, /<SignUp/);
  assert.match(form, /sendEmailCode/);
  assert.match(form, /verifyEmailCode/);
  assert.match(form, /unsafeMetadata: \{ signupIntent: "coach" \}/);
  assert.match(form, /oauth_google/);
  assert.match(form, /Continue with Google/);
  assert.match(form, /ParentSignupVerificationStep/);
  assert.match(form, /id="clerk-captcha"/);
  assert.doesNotMatch(form, /sendEmailLink/);
  assert.match(callback, /HandleSSOCallback/);
  assert.match(apply, /sso-callback/);
  assert.match(apply, /account_created/);
  assert.match(form, /account_start/);
  assert.match(apply, /event="start"/);
  assert.match(apply, /event="coach_apply_view"/);
  assert.match(apply, /Coach accounts are free/);
  assert.match(apply, /Enter your email for a 6-digit code/);
});

test("coach signup and leftover verify copy no longer say a verification link is optional", () => {
  const apply = read("src/app/(private)/coach/apply/[[...apply]]/page.tsx");
  const form = read("src/components/coach-signup-account.tsx");
  assert.match(apply, /COACH_TEAM_WEBSITE_OPTIONAL/);
  assert.equal(COACH_TEAM_WEBSITE_OPTIONAL, "Team website link is optional (asked in step 2).");
  assert.doesNotMatch(apply, /A verification link is optional/);
  assert.match(form, /COACH_SIGNUP_CODE_STAY/);
  assert.match(form, /COACH_SIGNUP_CODE_HELP/);
  assert.equal(COACH_SIGNUP_CODE_STAY, "Enter the 6-digit code we emailed you. Stay on this page.");
  assert.match(apply, /leftoverEmailLink/);
  assert.match(apply, /verify-email-address/);
  assert.match(form, /COACH_SIGNUP_EMAIL_LINK_RECOVERY/);
});

test("coach code screen keeps the stay-on-page line, Spam or Bulk hint, and Verify and continue", () => {
  const html = renderToStaticMarkup(
    <ParentSignupVerificationStep
      code=""
      verifying={false}
      submitLabel="Verify and continue"
      lead={COACH_SIGNUP_CODE_STAY}
      extraHelp={COACH_SIGNUP_CODE_HELP}
      onCodeChange={() => {}}
      onVerify={() => {}}
      onResend={() => {}}
      onChangeEmail={() => {}}
    />,
  );
  assert.match(html, /Enter the 6-digit code we emailed you\. Stay on this page\./);
  assert.match(html, /Check Spam or Bulk, especially Yahoo, AOL, or school email/);
  assert.match(html, /Verify and continue/);
  assert.match(html, /Resend code/);
  assert.doesNotMatch(html, /Verify and publish/);
  assert.doesNotMatch(html, /verification link/i);
});

test("coaches page says hand review once and lists three coach applying steps", () => {
  const coaches = read("src/app/(public)/coaches/page.tsx");
  const html = renderToStaticMarkup(<CoachHowApplyingWorks />);
  const board = renderToStaticMarkup(<HowApplyingWorks />);
  assert.match(coaches, /CoachHowApplyingWorks/);
  assert.doesNotMatch(coaches, /<HowApplyingWorks/);
  assert.equal(coaches.split("hand-approve every coach").length - 1, 0);
  assert.equal((coaches.match(/review every coach by hand/gi) ?? []).length, 0);
  assert.ok(coaches.includes("COACH_APPROVAL_WORDING"));
  assert.match(COACH_APPROVAL_WORDING, /We review applications by hand/);
  assert.match(html, /Create a coach account with a 6-digit email code, or Continue with Google/);
  assert.match(html, /Send your team, age group, county, and agreement to the Coach Code/);
  assert.match(html, /We approve coaches by hand, then you can search players/);
  assert.doesNotMatch(html, /The parent applies inside Player Pool/);
  assert.match(board, /The parent applies inside Player Pool/);
});

test("legacy Clerk coach verify URLs return to /coach/apply, and Google still uses the SSO callback", () => {
  assert.equal(legacyCoachSignupDestination("/coach/sign-up/verify-email-address"), "/coach/apply");
  assert.equal(
    legacyCoachSignupDestination("/coach/sign-up/sso-callback", "pickup=michael"),
    "/coach/apply/sso-callback?pickup=michael",
  );
  assert.equal(coachApplySsoCallbackHref({ pickup: "michael" }), "/coach/apply/sso-callback?pickup=michael");
  assert.equal(coachApplyHref({ utm_source: "fb" }), "/coach/apply?utm_source=fb");
});

test("privacy and terms describe coach sign-up as a 6-digit email code", () => {
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  assert.match(privacy, /Coach sign-up asks for an email and Clerk sends a 6-digit verification code/);
  assert.match(privacy, /enter that code on the same `\/coach\/apply` page/);
  assert.match(privacy, /coach account start/);
  assert.match(terms, /Coach sign-up also uses a 6-digit email verification code/);
  assert.match(privacy, /\*\*Last updated January 2, 2027\*\*/);
  assert.match(terms, /\*\*Last updated January 2, 2027\*\*/);
});
