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
      websiteUrl: "",
    }),
  );
  assert.match(parsed.fieldErrors.phone ?? "", /phone number/);
  assert.match(parsed.fieldErrors.organization ?? "", /organization/);
  assert.match(parsed.fieldErrors.yearsExperience ?? "", /whole number/);
  assert.equal(parsed.fieldErrors.proof, undefined);
});

test("proof is still required unless a call is requested", () => {
  const { websiteUrl: _unused, ...noProof } = required;
  void _unused;
  const missing = parseCoachApplication(form(noProof));
  assert.match(missing.fieldErrors.proof ?? "", /one link/);
  const call = parseCoachApplication(form({ ...noProof, callRequested: "on" }));
  assert.equal(call.fieldErrors.proof, undefined);
  assert.equal(call.proofKind, "call");
  assert.equal(call.verifyUrl, null);
});

test("the short application is name, team, county, state, and one proof link", () => {
  const parsed = parseSlimCoachApplication(
    form({
      fullName: "Jamie Coach",
      teamName: "Indy 12U",
      state: "IN",
      county: "Marion",
      proofUrl: "https://example.com/team",
      eligibility: "on",
      safetyRules: "on",
    }),
  );
  assert.deepEqual(parsed.fieldErrors, {});
  assert.equal(parsed.verifyUrl, "https://example.com/team");
  assert.equal(parsed.values.agesCoached, "");
  assert.equal(parsed.phone, null);
  const missing = parseSlimCoachApplication(form({ fullName: "Jamie Coach", teamName: "Indy 12U", state: "IN", county: "Marion" }));
  assert.match(missing.fieldErrors.proof ?? "", /proof link/);
  assert.match(missing.fieldErrors.eligibility ?? "", /disqualifying/);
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
