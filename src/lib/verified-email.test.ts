import assert from "node:assert/strict";
import test from "node:test";
import { pathRequiresVerifiedEmail } from "@/lib/verified-email";

test("signed-in areas need a verified email", () => {
  for (const path of [
    "/players/abc",
    "/parent",
    "/parent/player/new",
    "/parent/inbox",
    "/parent/inbox/abc",
    "/coach/search",
    "/coach/messages",
    "/coach/messages/abc",
    "/coach/profile",
    "/board",
    "/board/abc",
    "/board/new",
    "/admin",
  ]) {
    assert.equal(pathRequiresVerifiedEmail(path), true, path);
  }
});

test("public pages and sign-in, sign-up, setup, and the verify page are not gated", () => {
  for (const path of [
    "/",
    "/pricing",
    "/privacy",
    "/terms",
    "/conduct",
    "/coaches",
    "/contact",
    "/pg",
    "/sign-in",
    "/sign-up",
    "/coach/signup",
    "/coach/sign-up",
    "/coach/apply",
    "/continue",
    "/verify-email",
    "/unsubscribe/abc",
    "/news-unsubscribe/abc",
    "/api/cron/season-expire",
  ]) {
    assert.equal(pathRequiresVerifiedEmail(path), false, path);
  }
});

test("trailing slashes do not change the result", () => {
  assert.equal(pathRequiresVerifiedEmail("/parent/"), true);
  assert.equal(pathRequiresVerifiedEmail("/verify-email/"), false);
  assert.equal(pathRequiresVerifiedEmail("/coaches/"), false);
});
