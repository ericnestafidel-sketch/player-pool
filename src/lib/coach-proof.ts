/**
 * A verification link is optional. Hand approval may use a link, a listing, a reference, or another check.
 * A reference name and email, and a team listing ID, are for admins only.
 */

export const NO_COACH_LINK_FLAG = "No link given, verify manually";

/** Pending-card flag when the coach did not give a verification URL. */
export function coachMissingLinkFlag(verifyUrl: string | null | undefined): string | null {
  return verifyUrl?.trim() ? null : NO_COACH_LINK_FLAG;
}

export const PROOF_PLATFORMS = [
  { id: "usssa", label: "USSSA" },
  { id: "perfect-game", label: "Perfect Game" },
  { id: "gamechanger", label: "GameChanger" },
] as const;

export const SLIM_REFERENCE_ROLES = ["League director", "Club admin"] as const;

export type ProofPlatformId = (typeof PROOF_PLATFORMS)[number]["id"];
export type SlimReferenceRole = (typeof SLIM_REFERENCE_ROLES)[number];

export type ProofLine = {
  label: string;
  value: string;
  href: string | null;
};

const PLATFORM_LABELS = new Map(PROOF_PLATFORMS.map((item) => [item.id, item.label]));

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "mail.com",
  "comcast.net",
  "sbcglobal.net",
  "att.net",
  "verizon.net",
  "ymail.com",
]);

export function proofPlatformLabel(id: string | null): string | null {
  if (!id) return null;
  return PLATFORM_LABELS.get(id as ProofPlatformId) ?? null;
}

export function isProofPlatform(value: string): value is ProofPlatformId {
  return PLATFORM_LABELS.has(value as ProofPlatformId);
}

export function isSlimReferenceRole(value: string): value is SlimReferenceRole {
  return (SLIM_REFERENCE_ROLES as readonly string[]).includes(value);
}

export function emailDomain(email: string): string | null {
  const at = email.trim().toLowerCase().lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.trim().toLowerCase().slice(at + 1);
  return domain.includes(".") ? domain : null;
}

export function isClubDomainEmail(email: string): boolean {
  const domain = emailDomain(email);
  if (!domain) return false;
  return !PUBLIC_EMAIL_DOMAINS.has(domain);
}

/** A platform listing needs an ID or URL, not the team name typed again. */
export function platformListingError(teamId: string, teamName: string): string | null {
  const value = teamId.trim();
  if (value.length < 2) return "Enter the team listing ID or listing link, not the team name alone.";
  if (value.toLowerCase() === teamName.trim().toLowerCase()) {
    return "A team name alone is not enough. Enter the USSSA, Perfect Game, or GameChanger listing ID or link.";
  }
  if (!/\d/.test(value) && !/^https:\/\//i.test(value)) {
    return "Enter the team listing ID or an https listing link.";
  }
  return null;
}

export function coachHasVerifiableProof(input: {
  verifyUrl: string | null;
  proofPlatform: string | null;
  proofTeamId: string | null;
  teamName: string;
  accountEmail: string;
  proofKind: string | null;
  references: { name: string; role: string; contact: string }[];
}): boolean {
  if (input.verifyUrl && /^https:\/\//i.test(input.verifyUrl.trim())) return true;
  if (
    isProofPlatform(input.proofPlatform ?? "") &&
    input.proofTeamId &&
    !platformListingError(input.proofTeamId, input.teamName)
  ) {
    return true;
  }
  if (input.proofKind === "club-email" && isClubDomainEmail(input.accountEmail)) return true;
  return input.references.some(
    (ref) => ref.name.trim().length >= 2 && isSlimReferenceRole(ref.role) && ref.contact.includes("@"),
  );
}

/** Admin review lines. Reference contact is text, never a link. */
export function coachProofLines(input: {
  verifyUrl: string | null;
  proofPlatform: string | null;
  proofTeamId: string | null;
  verifyByEmail: boolean;
  proofKind?: string | null;
  accountEmail?: string | null;
  references: { name: string; role: string; contact: string }[];
}): ProofLine[] {
  const lines: ProofLine[] = [];
  const link = input.verifyUrl?.trim() ?? "";
  if (link) {
    lines.push({
      label: "Team or club page",
      value: link,
      href: /^https:\/\//i.test(link) ? link : null,
    });
  }
  const platform = proofPlatformLabel(input.proofPlatform);
  const teamId = input.proofTeamId?.trim() ?? "";
  if (platform && teamId) {
    lines.push({ label: platform, value: teamId, href: /^https:\/\//i.test(teamId) ? teamId : null });
  }
  if (input.proofKind === "club-email" && input.accountEmail) {
    lines.push({
      label: "Club-domain email",
      value: input.accountEmail,
      href: null,
    });
  }
  for (const ref of input.references) {
    lines.push({
      label: `Reference, ${ref.role} (admins only)`,
      value: `${ref.name} · ${ref.contact}`,
      href: null,
    });
  }
  if (input.verifyByEmail) {
    lines.push({
      label: "Email request",
      value: "The coach asked us to email the account address. That request alone is not enough for approval.",
      href: null,
    });
  }
  return lines;
}
