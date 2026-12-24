/**
 * Admin-only coach approval log. Unknown fields stay "unknown".
 * This is a record of the hand review, not a background check.
 */

export const APPROVAL_SOURCES = [
  { id: "facebook", label: "Facebook" },
  { id: "online", label: "Online" },
  { id: "teamWebsite", label: "Team website" },
  { id: "google", label: "Google" },
] as const;

export type ApprovalSourceId = (typeof APPROVAL_SOURCES)[number]["id"];

export type CoachApprovalLog = {
  coachId: string;
  coachName: string;
  teamName: string;
  county: string;
  state: string;
  email: string;
  approvedAt: Date | null;
  approvedBy: string | null;
  checkedFacebook: boolean;
  checkedOnline: boolean;
  checkedTeamWebsite: boolean;
  checkedGoogle: boolean;
  sourceLinks: string;
  resultNotes: string;
  referenceContacted: "yes" | "no" | "unknown";
  referenceReply: string;
  recheckDate: string | null;
};

export function unknownText(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : "unknown";
}

export function backfillApprovalLog(input: {
  coachId: string;
  fullName: string;
  teamName: string;
  county: string;
  state: string;
  email: string;
  approvedAt: Date | null;
  approvedBy: string | null;
  verifyUrl: string | null;
}): CoachApprovalLog {
  return {
    coachId: input.coachId,
    coachName: unknownText(input.fullName),
    teamName: unknownText(input.teamName),
    county: unknownText(input.county),
    state: unknownText(input.state),
    email: unknownText(input.email),
    approvedAt: input.approvedAt,
    approvedBy: input.approvedBy,
    checkedFacebook: false,
    checkedOnline: false,
    checkedTeamWebsite: false,
    checkedGoogle: false,
    sourceLinks: unknownText(input.verifyUrl),
    resultNotes: "unknown",
    referenceContacted: "unknown",
    referenceReply: "unknown",
    recheckDate: null,
  };
}
