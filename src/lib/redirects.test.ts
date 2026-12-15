import assert from "node:assert/strict";
import test from "node:test";
import { coachExtendPath, safeRedirectPath, withRedirect } from "@/lib/redirects";

test("sign-up redirects stay on known app paths", () => {
  assert.equal(safeRedirectPath("/parent"), "/parent");
  assert.equal(safeRedirectPath("/parent/player/new"), "/parent/player/new");
  assert.equal(safeRedirectPath("/coach/search/"), "/coach/search");
  assert.equal(safeRedirectPath("%2Fparent%2Finbox"), "/parent/inbox");
  assert.equal(safeRedirectPath("https://evil.example/parent"), null);
  assert.equal(safeRedirectPath("//evil.example"), null);
  assert.equal(safeRedirectPath("/parent?next=https://evil.example"), null);
  assert.equal(safeRedirectPath("/coach/messages"), null);
  assert.equal(safeRedirectPath("/board"), "/board");
  const extend = "/board/11111111-1111-4111-8111-111111111111/extend/2027-06-24";
  assert.equal(coachExtendPath(extend), extend);
  assert.equal(safeRedirectPath(extend), extend);
  assert.equal(safeRedirectPath("/board/not-an-id/extend/2027-06-24"), null);
  assert.equal(withRedirect("/sign-in", extend), `/sign-in?redirect_url=${encodeURIComponent(extend)}`);
  assert.equal(withRedirect("/sign-up", "/parent"), "/sign-up?redirect_url=%2Fparent");
  const resume = "/resume/" + "a".repeat(43);
  assert.equal(safeRedirectPath(resume), resume);
  assert.equal(safeRedirectPath("/resume/short"), null);
});
