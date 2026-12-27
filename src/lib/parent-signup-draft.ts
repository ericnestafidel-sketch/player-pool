import {
  draftPositions,
  draftSkillLevels,
  parseParentDraftScreen1,
  screen1IsComplete,
  statusFromLookingFor,
  type ParentDraftScreen1,
} from "@/lib/parent-draft-screen1";
import { parentDraftPayload, type ParentDraftPayload } from "@/lib/signup-draft";
import type { PlayerInput } from "@/lib/player-rules";
import { utmTouchFromDraftAttribution } from "@/lib/utm";

export function draftFirstPayload(draft: ParentDraftScreen1): ParentDraftPayload {
  return parentDraftPayload({
    kind: "draft-first",
    sport: "baseball",
    birthYear: "",
    ageGroup: draft.ageGroup,
    positions: draftPositions(draft),
    skillLevels: draftSkillLevels(draft),
    state: draft.state,
    county: draft.county,
    pickupEvent: draft.listing,
    status: statusFromLookingFor(draft.lookingFor),
    lookingFor: draft.lookingFor,
    primaryPosition: draft.primaryPosition,
    alsoPlays: draft.alsoPlays,
    level: draft.level,
    guardianAgreed: draft.guardianAgreed,
    reviewAgreed: draft.reviewAgreed,
    attribution: draft.attribution,
    travelMiles: "",
    note: "",
    stats: [],
    highlights: [],
    availability: {},
  });
}

export function screen1FromPayload(payload: ParentDraftPayload | null | undefined): ParentDraftScreen1 {
  const lookingFor = payload?.lookingFor || (payload?.status === "pickup" ? "fill-in" : payload?.status === "full" ? "roster" : "");
  return parseParentDraftScreen1({
    listing: payload?.pickupEvent,
    ageGroup: payload?.ageGroup,
    state: payload?.state,
    county: payload?.county,
    primaryPosition: payload?.primaryPosition || payload?.positions[0],
    alsoPlays: payload?.alsoPlays?.length ? payload.alsoPlays : payload?.positions.slice(1),
    lookingFor,
    level: payload?.level || payload?.skillLevels[0] || "",
    guardianAgreed: payload?.guardianAgreed,
    reviewAgreed: payload?.reviewAgreed,
    attribution: payload?.attribution,
    step: 3,
  });
}

export function playerInputFromDraft(draft: ParentDraftScreen1): PlayerInput | null {
  if (!screen1IsComplete(draft) || !draft.guardianAgreed || !draft.reviewAgreed) return null;
  return {
    sport: "baseball",
    birthYear: null,
    ageGroup: draft.ageGroup,
    positions: draftPositions(draft),
    skillLevels: draftSkillLevels(draft),
    state: draft.state,
    county: draft.county,
    pickupEvent: draft.listing || null,
    status: statusFromLookingFor(draft.lookingFor),
    lookingFor: draft.lookingFor || null,
    travelMiles: null,
    note: null,
    stats: [],
    highlights: [],
    weekends: [],
  };
}

export function affiliateTouchFromDraft(draft: ParentDraftScreen1, now = new Date()) {
  if (draft.attribution.utm_medium !== "affiliate" || !draft.attribution.utm_source) return null;
  return {
    source: draft.attribution.utm_source,
    medium: "affiliate" as const,
    campaign: draft.attribution.utm_campaign ?? "",
    landedAt: now.toISOString(),
  };
}

export function utmTouchFromParentDraft(draft: ParentDraftScreen1, now = new Date()) {
  return utmTouchFromDraftAttribution(draft.attribution, now);
}
