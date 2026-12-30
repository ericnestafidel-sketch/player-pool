import assert from "node:assert/strict";
import test from "node:test";
import {
  RESCUE_PURPOSE,
  canSendRescue,
  coachDraftPayload,
  normalizeDraftEmail,
  parentDraftPayload,
  rescueEmailCopy,
  resumeEmailCopy,
  type RescueDraft,
} from "@/lib/signup-draft";

const NOW = new Date("2026-12-15T18:00:00.000Z");

function draft(partial: Partial<RescueDraft> = {}): RescueDraft {
  return {
    rescueOptIn: true,
    rescueOptInAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
    rescueSentAt: null,
    unsubscribedAt: null,
    completedAt: null,
    updatedAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
    hasAddress: true,
    ...partial,
  };
}

test("a parent draft drops contact details and keeps county and state", () => {
  const payload = parentDraftPayload({
    ageGroup: "12U",
    state: "in",
    county: "Hamilton",
    note: "Email me at parent@example.com or 317-555-1212",
    town: "Carmel",
    email: "parent@example.com",
    phone: "317-555-1212",
  });
  assert.equal(payload.state, "IN");
  assert.equal(payload.county, "Hamilton");
  assert.equal(payload.note, "");
  assert.equal("email" in payload, false);
  assert.equal("phone" in payload, false);
  assert.equal("town" in payload, false);
  const attributed = parentDraftPayload({
    attribution: {
      utm_source: "fb",
      utm_content: "parent-fill-in",
      landing_page: "/board",
      first_touch_at: "2026-12-22T18:00:00.000Z",
    },
  });
  assert.equal(attributed.attribution.landing_page, "/board");
  assert.equal(attributed.attribution.utm_content, "parent-fill-in");
  assert.equal(normalizeDraftEmail(" Parent@Example.com "), "parent@example.com");
  assert.equal(normalizeDraftEmail("not-an-email"), null);
});

test("a coach draft keeps name, team, county, and one https proof link", () => {
  const payload = coachDraftPayload({
    fullName: "Jamie Coach",
    teamName: "Indy 12U",
    agesCoached: "12U",
    state: "IN",
    county: "Marion",
    proofUrl: "https://example.com/team",
    phone: "317-555-0100",
  });
  assert.equal(payload.fullName, "Jamie Coach");
  assert.equal(payload.agesCoached, "12U");
  assert.equal(payload.county, "Marion");
  assert.equal(payload.proofUrl, "https://example.com/team");
  assert.equal(coachDraftPayload({ proofUrl: "http://example.com" }).proofUrl, "");
  const withReference = coachDraftPayload({
    refName: "Pat Director",
    refEmail: "Pat@League.example",
    proofPlatform: "usssa",
    proofTeamId: "Indy Bandits",
    verifyByEmail: "on",
  });
  assert.equal(withReference.refEmail, "pat@league.example");
  assert.equal(withReference.proofPlatform, "usssa");
  assert.equal(withReference.proofTeamId, "Indy Bandits");
  assert.equal(withReference.verifyByEmail, true);
  assert.equal(coachDraftPayload({ proofTeamId: "317-555-0100" }).proofTeamId, "");
});

test("rescue sends once, only with a logged opt-in, and stops after unsubscribe or completion", () => {
  assert.equal(canSendRescue(draft(), NOW), true);
  assert.equal(canSendRescue(draft({ rescueOptIn: false, rescueOptInAt: null }), NOW), false);
  assert.equal(canSendRescue(draft({ rescueSentAt: NOW }), NOW), false);
  assert.equal(canSendRescue(draft({ resumeSentAt: NOW }), NOW), false);
  assert.equal(canSendRescue(draft({ unsubscribedAt: NOW }), NOW), false);
  assert.equal(canSendRescue(draft({ completedAt: NOW }), NOW), false);
  assert.equal(canSendRescue(draft({ hasAddress: false }), NOW), false);
  assert.equal(canSendRescue(draft({ updatedAt: new Date(NOW.getTime() - 10 * 60 * 1000) }), NOW), false);
  const copy = rescueEmailCopy({
    resumeUrl: "https://player-pool.net/resume/token",
    unsubscribeUrl: "https://player-pool.net/unsubscribe/rescue/token",
  });
  assert.match(copy.text, new RegExp(RESCUE_PURPOSE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(copy.text, /Unsubscribe/);
  assert.match(copy.text, /will not send another/);
  assert.doesNotMatch(copy.text, /Player #|@example\.com|317-/);
  const resume = resumeEmailCopy({ resumeUrl: "https://player-pool.net/resume/token" });
  assert.match(resume.text, /same draft/);
  assert.doesNotMatch(resume.text, /Player #/);
});
