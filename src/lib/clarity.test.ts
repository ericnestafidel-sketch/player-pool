import assert from "node:assert/strict";
import test from "node:test";
import {
  CLARITY_LEGAL_ENV,
  CLARITY_PROJECT_ENV,
  clarityBootstrap,
  clarityProjectId,
  isClarityMarketingPath,
} from "@/lib/clarity";

test("Clarity stays off until the project id and legal review are both set", () => {
  assert.equal(clarityProjectId({}), null);
  assert.equal(clarityProjectId({ CLARITY_PROJECT_ID: "abc123" }), null);
  assert.equal(clarityProjectId({ CLARITY_PROJECT_ID: "abc123", CLARITY_LEGAL_REVIEW: "pending" }), null);
  assert.equal(clarityProjectId({ CLARITY_PROJECT_ID: "not id", CLARITY_LEGAL_REVIEW: "approved" }), null);
  assert.equal(clarityProjectId({ CLARITY_PROJECT_ID: "abc123", CLARITY_LEGAL_REVIEW: "approved" }), "abc123");
  assert.equal(CLARITY_PROJECT_ENV, "CLARITY_PROJECT_ID");
  assert.equal(CLARITY_LEGAL_ENV, "CLARITY_LEGAL_REVIEW");
});

test("Clarity is limited to public marketing pages and masks every node", () => {
  for (const path of ["/", "/pricing", "/coaches", "/board", "/indianapolis-12u", "/guest-players"]) {
    assert.equal(isClarityMarketingPath(path), true, path);
  }
  for (const path of [
    "/sign-up",
    "/sign-in",
    "/coach/apply",
    "/coach/signup",
    "/contact",
    "/request-metro",
    "/parent",
    "/parent/player/new",
    "/players/abc",
    "/admin",
    "/privacy",
    "/terms",
    "/resume/token",
  ]) {
    assert.equal(isClarityMarketingPath(path), false, path);
  }
  const script = clarityBootstrap("abc123");
  assert.match(script, /data-clarity-mask/);
  assert.match(script, /clarity-mask/);
  assert.match(script, /https:\/\/www\.clarity\.ms\/tag\//);
  assert.match(script, /"abc123"/);
  assert.doesNotMatch(script, /clarity-unmask/);
});
