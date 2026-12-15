/**
 * One proof is enough for a coach application to reach admin review.
 * A reference name and email, and a team ID, are for admins only.
 */

export const PROOF_PLATFORMS = [
  { id: "usssa", label: "USSSA" },
  { id: "perfect-game", label: "Perfect Game" },
  { id: "gamechanger", label: "GameChanger" },
] as const;

export const SLIM_REFERENCE_ROLES = ["League director", "Tournament director", "Club admin"] as const;

export type ProofPlatformId = (typeof PROOF_PLATFORMS)[number]["id"];
export type SlimReferenceRole = (typeof SLIM_REFERENCE_ROLES)[number];

export type ProofLine = {
  label: string;
  value: string;
  href: string | null;
};

const PLATFORM_LABELS = new Map(PROOF_PLATFORMS.map((item) => [item.id, item.label]));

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

/** Admin review lines. Reference contact is text, never a link. */
export function coachProofLines(input: {
  verifyUrl: string | null;
  proofPlatform: string | null;
  proofTeamId: string | null;
  verifyByEmail: boolean;
  references: { name: string; role: string; contact: string }[];
}): ProofLine[] {
  const lines: ProofLine[] = [];
  const link = input.verifyUrl?.trim() ?? "";
  if (link) {
    lines.push({
      label: "Link",
      value: link,
      href: /^https:\/\//i.test(link) ? link : null,
    });
  }
  const platform = proofPlatformLabel(input.proofPlatform);
  const teamId = input.proofTeamId?.trim() ?? "";
  if (platform && teamId) {
    lines.push({ label: platform, value: teamId, href: null });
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
      label: "Verify by email",
      value: "Email this coach's account address with a question or two before approving.",
      href: null,
    });
  }
  return lines;
}
