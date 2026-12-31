import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  COACH_SIGNUP_CODE_HELP,
  COACH_SIGNUP_RATE_LIMIT,
  COACH_SIGNUP_RATE_LIMIT_GOOGLE,
  coachSignupRateLimitMessage,
  isClerkRateLimitMessage,
  isCoachEmailCodeStep,
  pageShowsGoogleSignIn,
} from "@/lib/coach-signup-code";
import { isMetaInAppBrowser } from "@/lib/in-app-browser";

test("coach email-code help mentions delay and Spam or Bulk for Yahoo, AOL, and school mail", () => {
  assert.equal(
    COACH_SIGNUP_CODE_HELP,
    "Codes can take a minute. Check Spam or Bulk, especially Yahoo, AOL, or school email.",
  );
  const apply = readFileSync(path.join(process.cwd(), "src/app/(private)/coach/apply/[[...apply]]/page.tsx"), "utf8");
  const account = readFileSync(path.join(process.cwd(), "src/components/coach-apply-account.tsx"), "utf8");
  const form = readFileSync(path.join(process.cwd(), "src/components/coach-signup-account.tsx"), "utf8");
  assert.match(apply, /CoachApplyAccount/);
  assert.match(apply, /CoachSignupAccount/);
  assert.match(form, /COACH_SIGNUP_CODE_HELP/);
  assert.match(form, /coachSignupRateLimitMessage/);
  assert.match(form, /COACH_SIGNUP_CODE_STAY/);
  assert.match(account, /coach-signup-email/);
  assert.equal(isCoachEmailCodeStep("/coach/apply/verify-email-address"), true);
  assert.equal(isCoachEmailCodeStep("/coach/apply", "Verify your email"), true);
  assert.equal(isCoachEmailCodeStep("/coach/apply", "Create a coach account"), false);
});

test("Clerk too-many-code errors get a 15-minute wait, and Google only when that button is shown", () => {
  assert.equal(isClerkRateLimitMessage("Too many verification codes"), true);
  assert.equal(isClerkRateLimitMessage("Too many requests. Please try again later."), true);
  assert.equal(isClerkRateLimitMessage("Incorrect code"), false);
  assert.equal(coachSignupRateLimitMessage(false), COACH_SIGNUP_RATE_LIMIT);
  assert.equal(coachSignupRateLimitMessage(true), COACH_SIGNUP_RATE_LIMIT_GOOGLE);
  assert.doesNotMatch(COACH_SIGNUP_RATE_LIMIT, /Google/);
  assert.match(COACH_SIGNUP_RATE_LIMIT_GOOGLE, /Continue with Google/);
  assert.equal(pageShowsGoogleSignIn({ textContent: "Continue with Google" }), true);
  assert.equal(pageShowsGoogleSignIn({ textContent: "Enter verification code" }), false);
});

test("Facebook, Messenger, and Instagram in-app browsers are detected from the user agent", () => {
  assert.equal(isMetaInAppBrowser("Mozilla/5.0 FBAN/FBIOS"), true);
  assert.equal(isMetaInAppBrowser("Mozilla/5.0 Instagram 300.0.0"), true);
  assert.equal(isMetaInAppBrowser("Mozilla/5.0 Messenger"), true);
  assert.equal(isMetaInAppBrowser("Mozilla/5.0 Chrome/120.0.0.0"), false);
});
