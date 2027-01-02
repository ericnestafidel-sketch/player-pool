import assert from "node:assert/strict";
import test from "node:test";
import {
  PREVIEW_TRUST_LINE,
  PREVIEW_ZERO_NEEDS_LINE,
  countMatchingOpenNeeds,
  matchedNeedsPreviewLine,
  pickupPreviewCountLine,
  previewCountLine,
  type PreviewMatchNeed,
} from "@/lib/preview-match";
import { PICKUP_EVENT } from "@/lib/cooperstown-pickup";

const NOW = new Date("2026-06-01T16:00:00.000Z");

const PLAYER = {
  ageGroup: "12U",
  positions: ["Catcher"],
  skillLevels: [] as string[],
  state: "IN",
  county: "Hamilton",
};

function need(overrides: Partial<PreviewMatchNeed> = {}): PreviewMatchNeed {
  return {
    coachId: "coach-1",
    ageGroup: "12U",
    positions: ["Catcher"],
    skillLevels: [],
    state: "IN",
    county: "Hamilton",
    closedAt: null,
    hiddenAt: null,
    removedAt: null,
    closesOn: "2026-06-20",
    endsOn: "2026-06-21",
    coachState: "IN",
    coachCounty: "Hamilton",
    ...overrides,
  };
}

test("matched Needs count uses age, position, Utility, and about 45 miles", () => {
  assert.equal(countMatchingOpenNeeds(PLAYER, [need()], NOW), 1);
  assert.equal(
    countMatchingOpenNeeds(PLAYER, [need({ coachId: "coach-2", positions: ["Utility"] })], NOW),
    1,
  );
  assert.equal(
    countMatchingOpenNeeds(
      { ...PLAYER, positions: ["Utility"] },
      [need({ positions: ["Pitcher"] })],
      NOW,
    ),
    1,
  );
  assert.equal(countMatchingOpenNeeds(PLAYER, [need({ positions: ["Pitcher"] })], NOW), 0);
  assert.equal(countMatchingOpenNeeds(PLAYER, [need({ ageGroup: "10U" })], NOW), 0);
  assert.equal(
    countMatchingOpenNeeds(PLAYER, [need({ county: "Allen", coachCounty: "Allen" })], NOW),
    0,
  );
  assert.equal(
    countMatchingOpenNeeds(
      PLAYER,
      [need(), need({ coachId: "coach-1", positions: ["Utility"] })],
      NOW,
    ),
    1,
  );
});

test("preview count copy names age and position, stays honest at zero, and never leaks identity", () => {
  assert.equal(matchedNeedsPreviewLine(3, "12U", "Catcher"), "3 teams near you are looking for a 12U catcher");
  assert.equal(matchedNeedsPreviewLine(1, "12U", "Catcher"), "1 team near you is looking for a 12U catcher");
  assert.equal(matchedNeedsPreviewLine(2, "11U", "Shortstop"), "2 teams near you are looking for an 11U shortstop");
  assert.equal(matchedNeedsPreviewLine(0, "12U", "Catcher"), PREVIEW_ZERO_NEEDS_LINE);
  assert.match(PREVIEW_ZERO_NEEDS_LINE, /Coaches get alerts when new players list/);
  assert.doesNotMatch(PREVIEW_ZERO_NEEDS_LINE, /\b0\b/);
  for (const line of [
    matchedNeedsPreviewLine(3, "12U", "Catcher") ?? "",
    PREVIEW_ZERO_NEEDS_LINE,
    PREVIEW_TRUST_LINE,
  ]) {
    assert.doesNotMatch(line, /@|317-|Carmel|team name|coach name/i);
  }
  assert.equal(pickupPreviewCountLine(7), "7 Cooperstown pickup spots are open");
  assert.equal(pickupPreviewCountLine(1), "1 Cooperstown pickup spot is open");
  assert.match(pickupPreviewCountLine(0) ?? "", /No Cooperstown pickup spots/);
  assert.equal(
    previewCountLine({
      listing: PICKUP_EVENT,
      nearbyNeeds: 9,
      pickupSpots: 4,
      ageGroup: "12U",
      position: "Pitcher",
    }),
    "4 Cooperstown pickup spots are open",
  );
});
