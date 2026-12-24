/**
 * Parent Report on a coach suspends that coach immediately.
 * Listing reports and email/contact reports go to staff review and do not auto-suspend.
 */

export function parentReportSuspendsCoach(): true {
  return true;
}

export function listingReportAutoSuspends(): false {
  return false;
}

export function emailReportAutoSuspends(): false {
  return false;
}

export function coachAccessAfterStatus(status: string | null | undefined): {
  search: boolean;
  messages: boolean;
  alerts: boolean;
  playerRead: boolean;
} {
  const approved = status === "approved";
  return {
    search: approved,
    messages: approved,
    alerts: approved,
    playerRead: approved,
  };
}

export function replyNudgeAllowed(coachStatus: string | null | undefined): boolean {
  return coachStatus === "approved";
}
