import assert from "node:assert/strict";
import test from "node:test";
import {
  SIGNUP_CODE_RESEND_COOLDOWN_MS,
  normalizeSignupVerificationCode,
  signupCodeResendReady,
  signupCodeResendWaitSeconds,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";

test("verification codes keep six digits from typing, paste, and autofill", () => {
  assert.equal(normalizeSignupVerificationCode("501096"), "501096");
  assert.equal(normalizeSignupVerificationCode(" 501096 "), "501096");
  assert.equal(normalizeSignupVerificationCode("501 096"), "501096");
  assert.equal(normalizeSignupVerificationCode("code: 501096"), "501096");
  assert.equal(normalizeSignupVerificationCode("50109"), "50109");
  assert.equal(normalizeSignupVerificationCode("50109699"), "501096");
  assert.equal(signupVerificationCodeReady("501096"), true);
  assert.equal(signupVerificationCodeReady("501 096"), true);
  assert.equal(signupVerificationCodeReady("50109"), false);
  assert.equal(signupVerificationCodeReady(""), false);
});

test("resend stays locked for the Clerk cooldown, then unlocks", () => {
  const sentAt = 1_000_000;
  assert.equal(signupCodeResendReady(0, sentAt), true);
  assert.equal(signupCodeResendReady(sentAt, sentAt), false);
  assert.equal(signupCodeResendWaitSeconds(sentAt, sentAt), 30);
  assert.equal(signupCodeResendReady(sentAt, sentAt + SIGNUP_CODE_RESEND_COOLDOWN_MS - 1), false);
  assert.equal(signupCodeResendReady(sentAt, sentAt + SIGNUP_CODE_RESEND_COOLDOWN_MS), true);
  assert.equal(signupCodeResendWaitSeconds(sentAt, sentAt + SIGNUP_CODE_RESEND_COOLDOWN_MS), 0);
});
