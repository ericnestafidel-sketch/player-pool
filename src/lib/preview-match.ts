/**
 * Preview matched-Needs count. Uses the same open-Need rule as coach alerts:
 * age group, position ("Utility" on either side matches any position), skill
 * when the Need lists one, and county centers within about 45 miles.
 * Returns a count only — never a team, coach, town, facility, or contact.
 */

import { PICKUP_EVENT } from "@/lib/cooperstown-pickup";
import { withIndefiniteArticle } from "@/lib/indefinite-article";
import {
  openNeedMatchesPlayer,
  type NewPlayerAlertNeed,
} from "@/lib/new-player-alert";

export const PREVIEW_ZERO_NEEDS_LINE =
  "No teams near you are looking for this player right now. Coaches get alerts when new players list.";

export const PREVIEW_TRUST_LINE =
  "Only signed-in, hand-approved coaches see this card. Location is county and state only, never a home address. Email and phone stay hidden; coaches reach you through Player Pool messages. You can delete the profile from your parent account.";

export const PREVIEW_PRIVACY_BULLETS = [
  "Only signed-in, hand-approved coaches see this listing.",
  "Location is county and state only. We never ask for a town or street address.",
  "Coaches contact you through Player Pool messages. Your email and phone stay private.",
] as const;

export const PREVIEW_CONSENT_SUMMARY =
  "Checking both boxes confirms you are 18 or older and this player's parent or legal guardian, that you reviewed the listing, and that you agree to the Terms and Privacy Policy. Player Pool will collect and store the player details on this card and show them to approved coaches.";

export const REVIEW_CONFIRMATION =
  "I reviewed these details and any highlight video. I agree before this profile shows to approved coaches.";

export const PREVIEW_PUBLISH_CTA = "Publish";

export type PreviewMatchPlayer = {
  ageGroup: string;
  positions: readonly string[];
  skillLevels: readonly string[];
  state: string;
  county: string;
};

export type PreviewMatchNeed = NewPlayerAlertNeed & {
  coachState: string;
  coachCounty: string;
};

/** Distinct teams whose open Need matches this draft. Utility matches any position. */
export function countMatchingOpenNeeds(
  player: PreviewMatchPlayer,
  needs: readonly PreviewMatchNeed[],
  now = new Date(),
): number {
  const teams = new Set<string>();
  for (const need of needs) {
    const matched = openNeedMatchesPlayer(
      player,
      need,
      { state: need.coachState, county: need.coachCounty },
      now,
    );
    if (matched) teams.add(need.coachId);
  }
  return teams.size;
}

function positionPhrase(position: string): string {
  const trimmed = position.trim();
  if (!trimmed) return "player";
  return trimmed.toLowerCase();
}

/**
 * Regular preview line. Zero stays honest and never invents a count.
 * The line never names a team, coach, town, facility, or contact.
 */
export function matchedNeedsPreviewLine(
  count: number,
  ageGroup: string,
  position: string,
): string | null {
  if (!ageGroup) return null;
  const n = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  if (n <= 0) return PREVIEW_ZERO_NEEDS_LINE;
  const role = positionPhrase(position);
  const who = withIndefiniteArticle(`${ageGroup} ${role}`);
  if (n === 1) return `1 team near you is looking for ${who}`;
  return `${n} teams near you are looking for ${who}`;
}

/** Cooperstown preview line. Counts open pickup spots, never a team or coach. */
export function pickupPreviewCountLine(spotsLeft: number | null): string | null {
  if (spotsLeft == null || !Number.isFinite(spotsLeft) || spotsLeft < 0) return null;
  const n = Math.trunc(spotsLeft);
  if (n <= 0) {
    return "No Cooperstown pickup spots are open right now. Coaches get alerts when new players list.";
  }
  if (n === 1) return "1 Cooperstown pickup spot is open";
  return `${n} Cooperstown pickup spots are open`;
}

export function previewCountLine(input: {
  listing: string;
  nearbyNeeds: number | null;
  pickupSpots: number | null;
  ageGroup: string;
  position: string;
}): string | null {
  if (input.listing === PICKUP_EVENT) return pickupPreviewCountLine(input.pickupSpots);
  if (input.nearbyNeeds == null) return null;
  return matchedNeedsPreviewLine(input.nearbyNeeds, input.ageGroup, input.position);
}
