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

test("a verification link is optional on the longer application", () => {
  const { websiteUrl: _unused, ...noProof } = required;
  void _unused;
  const missing = parseCoachApplication(form(noProof));
  assert.deepEqual(missing.fieldErrors, {});
  assert.equal(missing.verifyUrl, null);
  const call = parseCoachApplication(form({ ...noProof, callRequested: "on" }));
  assert.deepEqual(call.fieldErrors, {});
  assert.equal(call.verifyUrl, null);
});

function slimBase(extra: Record<string, string> = {}): FormData {
  return form({
    teamName: "Indy 12U",
    agesCoached: "12U",
    state: "IN",
    county: "Marion",
    agreement: "on",
    ...extra,
  });
}

test("an application with only team, age, county, and the agreement passes", () => {
  const parsed = parseSlimCoachApplication(slimBase());
  assert.deepEqual(parsed.fieldErrors, {});
  assert.equal(parsed.values.teamName, "Indy 12U");
  assert.equal(parsed.values.agesCoached, "12U");
  assert.equal(parsed.values.county, "Marion");
  assert.equal(parsed.values.state, "IN");
  assert.equal(parsed.values.eligibility, true);
  assert.equal(parsed.values.safetyRules, true);
  assert.equal(parsed.verifyUrl, null);
  assert.equal(parsed.proofKind, null);
  assert.equal(parsed.reference, null);
});

test("a missing team, age, or county fails", () => {
  const missingTeam = parseSlimCoachApplication(slimBase({ teamName: "" }));
  assert.match(missingTeam.fieldErrors.teamName ?? "", /team name/);
  const missingAge = parseSlimCoachApplication(slimBase({ agesCoached: "" }));
  assert.match(missingAge.fieldErrors.agesCoached ?? "", /age group/);
  const missingCounty = parseSlimCoachApplication(slimBase({ county: "" }));
  assert.match(missingCounty.fieldErrors.county ?? "", /county/i);
});

test("a missing agreement fails", () => {
  const missing = parseSlimCoachApplication(slimBase({ agreement: "" }));
  assert.match(missing.fieldErrors.agreement ?? "", /Coach Code|Terms|eligibility/i);
  assert.equal(missing.values.eligibility, false);
  assert.equal(missing.values.safetyRules, false);
});

test("the short application accepts an optional https link and still checks a started listing or reference", () => {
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
  assert.deepEqual(email.fieldErrors, {});
  assert.equal(email.verifyUrl, null);

  const badLink = parseSlimCoachApplication(slimBase({ proofUrl: "not a link" }));
  assert.match(badLink.fieldErrors.proof ?? "", /https/);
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
