import assert from "node:assert/strict";
import test from "node:test";
import {
  PARENT_SIGNUP_VERIFY_EXPIRED,
  PARENT_SIGNUP_VERIFY_OTHER_DEVICE,
  PARENT_SIGNUP_VERIFY_RECOVERY,
  parentSignupEmailLinkRecovery,
  parentSignupHasEmailLinkStatus,
  parentSignupResumeHref,
} from "@/lib/parent-signup-verify";

test("verify recovery sends the parent back to the saved draft", () => {
  assert.equal(parentSignupResumeHref(""), "/sign-up");
  assert.equal(parentSignupResumeHref("abc_DEF-123456789012"), "/sign-up?draft=abc_DEF-123456789012");
  assert.equal(parentSignupHasEmailLinkStatus("?draft=token"), false);
  assert.equal(parentSignupHasEmailLinkStatus("?draft=token&__clerk_status=verified"), true);
  assert.equal(parentSignupEmailLinkRecovery("client_mismatch"), PARENT_SIGNUP_VERIFY_OTHER_DEVICE);
  assert.equal(parentSignupEmailLinkRecovery("expired"), PARENT_SIGNUP_VERIFY_EXPIRED);
  assert.equal(parentSignupEmailLinkRecovery("failed"), PARENT_SIGNUP_VERIFY_RECOVERY);
  assert.equal(parentSignupEmailLinkRecovery(null), PARENT_SIGNUP_VERIFY_RECOVERY);
  assert.match(PARENT_SIGNUP_VERIFY_RECOVERY, /6-digit code/);
  assert.doesNotMatch(PARENT_SIGNUP_VERIFY_RECOVERY, /magic link/i);
});
