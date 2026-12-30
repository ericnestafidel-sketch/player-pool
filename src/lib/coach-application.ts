import { COACH_SIGNUP_AGE_GROUPS, ORGANIZATIONS, REFERENCE_ROLES } from "@/lib/coach-options";
import {
  isClubDomainEmail,
  isProofPlatform,
  isSlimReferenceRole,
  platformListingError,
} from "@/lib/coach-proof";
import { canonicalCounty } from "@/lib/counties";
import { isLaunchState, launchStateMessage } from "@/lib/launch";
import { httpUrlError, locationError } from "@/lib/safety";
import { isUsState } from "@/lib/states";

export type FieldErrors = Record<string, string>;

export type CoachApplicationValues = {
  fullName: string;
  phone: string;
  teamName: string;
  organization: string;
  agesCoached: string;
  yearsExperience: string;
  state: string;
  county: string;
  websiteUrl: string;
  leagueUrl: string;
  socialUrl: string;
  rosterUrl: string;
  callRequested: boolean;
  useNote: string;
  refName: string;
  refRole: string;
  refTeam: string;
  refContact: string;
  eligibility: boolean;
  safetyRules: boolean;
};

export type CoachReferenceInput = {
  name: string;
  role: string;
  teamOrg: string;
  contact: string;
};

export type ParsedCoachApplication = {
  values: CoachApplicationValues;
  fieldErrors: FieldErrors;
  phone: string | null;
  organization: string;
  yearsExperience: number | null;
  useNote: string;
  proofKind: string | null;
  verifyUrl: string | null;
  proofPlatform: string | null;
  proofTeamId: string | null;
  verifyByEmail: boolean;
  callRequested: boolean;
  reference: CoachReferenceInput | null;
};

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USE_NOTE_MAX = 2000;

function digitCount(value: string): number {
  return value.replace(/\D/g, "").length;
}

/** A phone if given: 7–15 digits, allowing common punctuation. */
export function phoneFormatError(value: string, blankMessage: string): string | null {
  if (!value) return null;
  const digits = digitCount(value);
  if (digits < 7 || digits > 15) return blankMessage;
  return null;
}

/** An email address or a phone number. */
export function emailOrPhoneError(value: string, message: string): string | null {
  if (!value) return null;
  if (EMAIL_RE.test(value)) return null;
  if (phoneFormatError(value, message) === null) return null;
  return message;
}

export function valuesFromFormData(formData: FormData): CoachApplicationValues {
  return {
    fullName: text(formData.get("fullName")),
    phone: text(formData.get("phone")),
    teamName: text(formData.get("teamName")),
    organization: text(formData.get("organization")),
    agesCoached: text(formData.get("agesCoached")),
    yearsExperience: text(formData.get("yearsExperience")),
    state: text(formData.get("state")),
    county: text(formData.get("county")),
    websiteUrl: text(formData.get("websiteUrl")),
    leagueUrl: text(formData.get("leagueUrl")),
    socialUrl: text(formData.get("socialUrl")),
    rosterUrl: text(formData.get("rosterUrl")),
    callRequested: formData.get("callRequested") === "on",
    useNote: text(formData.get("useNote")),
    refName: text(formData.get("refName")),
    refRole: text(formData.get("refRole")),
    refTeam: text(formData.get("refTeam")),
    refContact: text(formData.get("refContact")),
    eligibility: formData.get("eligibility") === "on",
    safetyRules: formData.get("safetyRules") === "on",
  };
}

export function parseCoachApplication(
  formData: FormData,
  options: { pickupCoach?: boolean } = {},
): ParsedCoachApplication {
  const values = valuesFromFormData(formData);
  const fieldErrors: FieldErrors = {};

  if (values.fullName.length < 2) fieldErrors.fullName = "Enter your full name.";
  const phoneError = phoneFormatError(
    values.phone,
    "Enter a phone number, or leave it blank. It stays off player pages.",
  );
  if (phoneError) fieldErrors.phone = phoneError;
  if (values.teamName.length < 2) fieldErrors.teamName = "Enter your team name.";
  if (values.organization && !(ORGANIZATIONS as readonly string[]).includes(values.organization)) {
    fieldErrors.organization = "Choose an organization, or leave it blank.";
  }
  if (!COACH_SIGNUP_AGE_GROUPS.includes(values.agesCoached)) {
    fieldErrors.agesCoached = "Choose an age group.";
  }

  let yearsExperience: number | null = null;
  if (values.yearsExperience) {
    const years = Number(values.yearsExperience);
    if (!Number.isInteger(years) || years < 0 || years > 60) {
      fieldErrors.yearsExperience = "Enter years as a whole number, or leave it blank.";
    } else {
      yearsExperience = years;
    }
  }

  if (!isUsState(values.state)) {
    fieldErrors.state = "Choose a state.";
  } else if (!options.pickupCoach && !isLaunchState(values.state)) {
    fieldErrors.state = launchStateMessage();
  } else {
    const countyProblem = locationError(values.state, values.county);
    if (countyProblem) fieldErrors.county = countyProblem;
    else if (options.pickupCoach && !canonicalCounty(values.state, values.county)) {
      fieldErrors.county = "Choose a county from the list. County only, no town or address.";
    }
  }

  const proofs = [
    ["website", values.websiteUrl],
    ["league", values.leagueUrl],
    ["social", values.socialUrl],
    ["roster", values.rosterUrl],
  ] as const;
  const provided = proofs.filter(([, url]) => url.length > 0);
  for (const [, url] of provided) {
    const urlError = httpUrlError(url);
    if (urlError) {
      fieldErrors.proof = urlError;
      break;
    }
  }
  // A verification link is optional. If one is given, it still has to be a public URL.

  if (values.useNote.length > USE_NOTE_MAX) {
    fieldErrors.useNote = `Keep this under ${USE_NOTE_MAX} characters, or leave it blank.`;
  }

  const refStarted = Boolean(
    values.refName || values.refRole || values.refTeam || values.refContact,
  );
  if (refStarted) {
    if (values.refName.length < 2) fieldErrors.refName = "Enter a reference name, or clear the other reference fields.";
    if (values.refRole && !(REFERENCE_ROLES as readonly string[]).includes(values.refRole)) {
      fieldErrors.refRole = "Choose a reference role, or leave it blank.";
    }
    if (values.refTeam && values.refTeam.length < 2) {
      fieldErrors.refTeam = "Enter their team or organization, or leave it blank.";
    }
    const contactProblem = values.refContact
      ? emailOrPhoneError(values.refContact, "Enter an email or phone for the reference, or leave it blank.")
      : "Enter an email or phone for the reference, or clear the other reference fields.";
    if (contactProblem) fieldErrors.refContact = contactProblem;
  }

  if (!values.eligibility) {
    fieldErrors.eligibility = "Confirm you have no disqualifying criminal record or sanctions.";
  }
  if (!values.safetyRules) {
    fieldErrors.safetyRules = "Agree to the safety rules in the Coach Code of Conduct.";
  }

  const reference: CoachReferenceInput | null =
    values.refName.length >= 2 && values.refContact && !fieldErrors.refName && !fieldErrors.refRole && !fieldErrors.refTeam && !fieldErrors.refContact
      ? {
          name: values.refName,
          role: values.refRole,
          teamOrg: values.refTeam,
          contact: values.refContact,
        }
      : null;

  return {
    values,
    fieldErrors,
    phone: values.phone || null,
    organization: values.organization,
    yearsExperience,
    useNote: values.useNote,
    proofKind: provided[0]?.[0] ?? null,
    verifyUrl: provided[0]?.[1] || null,
    proofPlatform: null,
    proofTeamId: null,
    verifyByEmail: false,
    callRequested: values.callRequested,
    reference,
  };
}

const CONTACT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/;

function httpsUrlError(value: string): string | null {
  const problem = httpUrlError(value);
  if (problem) return "Use an https link.";
  if (!value.trim().toLowerCase().startsWith("https://")) return "Use an https link.";
  return null;
}

/** Age groups from checkboxes, a select, or a comma-separated draft value. */
export function agesCoachedFromForm(formData: FormData): string {
  const raw = [...formData.getAll("agesCoached"), ...formData.getAll("ages")]
    .filter((value): value is string => typeof value === "string")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  return COACH_SIGNUP_AGE_GROUPS.filter((age) => raw.includes(age)).join(", ");
}

/**
 * The public coach application requires team name, age group, county (with its state),
 * and one agreement covering the Coach Code, eligibility, and Terms.
 * State stays because a county name is not unique across Indiana, Illinois, and Ohio.
 * A verification link is optional. Name and references are optional too.
 * A reference is an adult. The name and email are for admins only.
 */
export function parseSlimCoachApplication(
  formData: FormData,
  accountEmail = "",
  options: { pickupCoach?: boolean } = {},
): ParsedCoachApplication {
  const fullName = text(formData.get("fullName"));
  const teamName = text(formData.get("teamName"));
  const agesCoached = agesCoachedFromForm(formData);
  const state = text(formData.get("state"));
  const county = text(formData.get("county"));
  const proofUrl = text(formData.get("proofUrl"));
  const platformRaw = text(formData.get("proofPlatform"));
  const teamId = text(formData.get("proofTeamId")).slice(0, 120);
  const refName = text(formData.get("refName")).slice(0, 80);
  const refRole = text(formData.get("refRole"));
  const refEmail = text(formData.get("refEmail")).toLowerCase().slice(0, 200);
  const verifyByEmail = formData.get("verifyByEmail") === "on";
  const clubEmail = formData.get("clubEmail") === "on";
  const agreed =
    formData.get("agreement") === "on" ||
    (formData.get("eligibility") === "on" && formData.get("safetyRules") === "on");
  const eligibility = agreed;
  const safetyRules = agreed;
  const values: CoachApplicationValues = {
    fullName,
    phone: "",
    teamName,
    organization: "",
    agesCoached,
    yearsExperience: "",
    state,
    county,
    websiteUrl: proofUrl,
    leagueUrl: "",
    socialUrl: "",
    rosterUrl: "",
    callRequested: false,
    useNote: "",
    refName,
    refRole,
    refTeam: "",
    refContact: refEmail,
    eligibility,
    safetyRules,
  };
  const fieldErrors: FieldErrors = {};
  if (fullName && fullName.length < 2) fieldErrors.fullName = "Enter your full name, or leave it blank.";
  if (teamName.length < 2) fieldErrors.teamName = "Enter your team name.";
  if (!agesCoached) fieldErrors.agesCoached = "Choose an age group.";
  if (!agreed) {
    fieldErrors.agreement =
      "Agree to the Coach Code of Conduct, the eligibility confirmation, and the Terms of Use.";
  }
  if (!isUsState(state)) fieldErrors.state = "Choose a state.";
  else if (!options.pickupCoach && !isLaunchState(state)) fieldErrors.state = launchStateMessage();
  else {
    const countyProblem = locationError(state, county);
    if (countyProblem) fieldErrors.county = countyProblem;
    else if (options.pickupCoach && !canonicalCounty(state, county)) {
      fieldErrors.county = "Choose a county from the list. County only, no town or address.";
    }
  }

  const linkError = proofUrl ? httpsUrlError(proofUrl) : null;
  const linkOk = Boolean(proofUrl) && !linkError;
  if (linkError) fieldErrors.proof = linkError;
  const platformStarted = Boolean(platformRaw || teamId);
  let platformError: string | null = null;
  if (platformStarted) {
    if (!isProofPlatform(platformRaw)) platformError = "Choose USSSA, Perfect Game, or GameChanger.";
    else if (CONTACT_RE.test(teamId) || PHONE_RE.test(teamId)) {
      platformError = "Enter a team listing ID or link, not an email or phone number.";
    } else {
      platformError = platformListingError(teamId, teamName);
    }
  }
  if (platformError) fieldErrors.proofPlatform = platformError;
  const platformOk = platformStarted && !platformError && isProofPlatform(platformRaw);
  const refStarted = Boolean(refName || refRole || refEmail);
  let refError: string | null = null;
  if (refStarted) {
    if (refName.length < 2) refError = "Enter the reference's name.";
    else if (!isSlimReferenceRole(refRole)) refError = "Choose league director or club admin.";
    else if (!EMAIL_RE.test(refEmail)) refError = "Enter the reference's email address.";
  }
  if (refError) fieldErrors.refEmail = refError;
  const refOk = refStarted && !refError;
  const clubOk = clubEmail && isClubDomainEmail(accountEmail);

  const proofKind = linkOk
    ? "website"
    : platformOk
      ? "platform"
      : refOk
        ? "reference"
        : clubOk
          ? "club-email"
          : null;
  return {
    values,
    fieldErrors,
    phone: null,
    organization: "",
    yearsExperience: null,
    useNote: "",
    proofKind,
    verifyUrl: linkOk ? proofUrl : null,
    proofPlatform: platformOk ? platformRaw : null,
    proofTeamId: platformOk ? teamId : null,
    verifyByEmail,
    callRequested: false,
    reference: refOk
      ? { name: refName, role: refRole, teamOrg: teamName, contact: refEmail }
      : null,
  };
}
