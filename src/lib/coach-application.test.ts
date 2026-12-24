import assert from "node:assert/strict";
import test from "node:test";
import {
  emailOrPhoneError,
  parseCoachApplication,
  parseSlimCoachApplication,
  phoneFormatError,
  valuesFromFormData,
} from "@/lib/coach-application";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const required = {
  fullName: "Jamie Coach",
  teamName: "Indy 12U",
  agesCoached: "12U",
  state: "IN",
  county: "Marion",
  websiteUrl: "https://example.com/team",
  eligibility: "on",
  safetyRules: "on",
};

test("phone and email-or-phone format checks", () => {
  assert.equal(phoneFormatError("", "bad"), null);
  assert.equal(phoneFormatError("317-555-1212", "bad"), null);
  assert.match(phoneFormatError("123", "bad") ?? "", /bad/);
  assert.equal(emailOrPhoneError("ref@example.com", "bad"), null);
  assert.equal(emailOrPhoneError("(317) 555-1212", "bad"), null);
  assert.match(emailOrPhoneError("not-contact", "bad") ?? "", /bad/);
});

test("a complete required-only application is valid", () => {
  const parsed = parseCoachApplication(form(required));
  assert.deepEqual(parsed.fieldErrors, {});
  assert.equal(parsed.phone, null);
  assert.equal(parsed.organization, "");
  assert.equal(parsed.useNote, "");
  assert.equal(parsed.reference, null);
  assert.equal(parsed.proofKind, "website");
  assert.equal(parsed.verifyUrl, "https://example.com/team");
});

test("optional fields are accepted when valid, and a reference needs name plus contact", () => {
  const parsed = parseCoachApplication(
    form({
      ...required,
      phone: "317-555-0100",
      organization: "USSSA",
      yearsExperience: "8",
      useNote: "Looking for a weekend sub.",
      refName: "Pat Reference",
      refContact: "pat@example.com",
    }),
  );
  assert.deepEqual(parsed.fieldErrors, {});
  assert.equal(parsed.phone, "317-555-0100");
  assert.equal(parsed.organization, "USSSA");
  assert.equal(parsed.yearsExperience, 8);
  assert.deepEqual(parsed.reference, {
    name: "Pat Reference",
    role: "",
    teamOrg: "",
    contact: "pat@example.com",
  });
});

test("filling one reference field requires name and contact together", () => {
  const onlyName = parseCoachApplication(form({ ...required, refName: "Pat Reference" }));
  assert.match(onlyName.fieldErrors.refContact ?? "", /email or phone/);
  assert.equal(onlyName.reference, null);

  const onlyRole = parseCoachApplication(form({ ...required, refRole: "Another coach" }));
  assert.match(onlyRole.fieldErrors.refName ?? "", /reference name/);
  assert.match(onlyRole.fieldErrors.refContact ?? "", /email or phone/);

  const badContact = parseCoachApplication(
    form({ ...required, refName: "Pat Reference", refContact: "not-a-contact" }),
  );
  assert.match(badContact.fieldErrors.refContact ?? "", /email or phone/);
});

test("invalid optional formats are rejected without requiring the field", () => {
  const parsed = parseCoachApplication(
    form({
      ...required,
      phone: "12",
      organization: "Not a real org",
      yearsExperience: "two",
      callRequested: "on",
    }),
  );
  assert.match(parsed.fieldErrors.phone ?? "", /phone number/);
  assert.match(parsed.fieldErrors.organization ?? "", /organization/);
  assert.match(parsed.fieldErrors.yearsExperience ?? "", /whole number/);
  assert.equal(parsed.fieldErrors.proof, undefined);
});

test("proof is still required, and a call request is not enough", () => {
  const { websiteUrl: _unused, ...noProof } = required;
  void _unused;
  const missing = parseCoachApplication(form(noProof));
  assert.match(missing.fieldErrors.proof ?? "", /team or club page/);
  const call = parseCoachApplication(form({ ...noProof, callRequested: "on" }));
  assert.match(call.fieldErrors.proof ?? "", /not enough/);
  assert.equal(call.verifyUrl, null);
});

function slimBase(extra: Record<string, string> = {}): FormData {
  return form({
    fullName: "Jamie Coach",
    teamName: "Indy 12U",
    state: "IN",
    county: "Marion",
    eligibility: "on",
    safetyRules: "on",
    ...extra,
  });
}

test("the short application requires at least one verifiable proof", () => {
  const link = parseSlimCoachApplication(slimBase({ proofUrl: "https://example.com/team" }));
  assert.deepEqual(link.fieldErrors, {});
  assert.equal(link.proofKind, "website");
  assert.equal(link.verifyUrl, "https://example.com/team");
  assert.equal(link.reference, null);

  const teamNameOnly = parseSlimCoachApplication(
    slimBase({ teamName: "Indy Bandits", proofPlatform: "perfect-game", proofTeamId: "Indy Bandits" }),
  );
  assert.match(teamNameOnly.fieldErrors.proofPlatform ?? "", /team name alone/);
  const nameNotListing = parseSlimCoachApplication(slimBase({ proofPlatform: "perfect-game", proofTeamId: "Some Club" }));
  assert.match(nameNotListing.fieldErrors.proofPlatform ?? "", /listing ID/);
  const platform = parseSlimCoachApplication(slimBase({ proofPlatform: "perfect-game", proofTeamId: "PG-18442" }));
  assert.deepEqual(platform.fieldErrors, {});
  assert.equal(platform.proofKind, "platform");
  assert.equal(platform.proofPlatform, "perfect-game");
  assert.equal(platform.proofTeamId, "PG-18442");
  assert.equal(platform.verifyUrl, null);

  const reference = parseSlimCoachApplication(
    slimBase({ refName: "Pat Director", refRole: "League director", refEmail: "Pat@League.example" }),
  );
  assert.deepEqual(reference.fieldErrors, {});
  assert.equal(reference.proofKind, "reference");
  assert.equal(reference.reference?.contact, "pat@league.example");
  assert.equal(reference.reference?.role, "League director");

  const email = parseSlimCoachApplication(slimBase({ verifyByEmail: "on" }));
  assert.match(email.fieldErrors.proof ?? "", /email you/);
  assert.equal(email.verifyUrl, null);

  const withLinkAndEmail = parseSlimCoachApplication(
    slimBase({ proofUrl: "not a link", verifyByEmail: "on" }),
  );
  assert.match(withLinkAndEmail.fieldErrors.proof ?? "", /https/);

  const missing = parseSlimCoachApplication(slimBase());
  assert.match(missing.fieldErrors.proof ?? "", /at least one/);
  const httpOnly = parseSlimCoachApplication(slimBase({ proofUrl: "http://example.com/team" }));
  assert.match(httpOnly.fieldErrors.proof ?? "", /https/);
  const badTeam = parseSlimCoachApplication(slimBase({ proofPlatform: "usssa", proofTeamId: "coach@example.com" }));
  assert.match(badTeam.fieldErrors.proofPlatform ?? "", /not an email/);
  const badRef = parseSlimCoachApplication(slimBase({ refName: "Pat", refRole: "Parent", refEmail: "pat@league.example" }));
  assert.match(badRef.fieldErrors.refEmail ?? "", /league director/);
});

test("valuesFromFormData keeps entered fields for a failed submit", () => {
  const values = valuesFromFormData(
    form({
      ...required,
      phone: "317-555-0100",
      useNote: "Weekend sub",
      callRequested: "on",
    }),
  );
  assert.equal(values.fullName, "Jamie Coach");
  assert.equal(values.phone, "317-555-0100");
  assert.equal(values.useNote, "Weekend sub");
  assert.equal(values.callRequested, true);
  assert.equal(values.eligibility, true);
});
