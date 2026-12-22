import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeSignupVerificationCode,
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
