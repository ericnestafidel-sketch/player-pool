import type { PublicNeed } from "@/lib/board";
import { normalizeCountyName } from "@/lib/counties";

/** The nine-county Indianapolis metro used by the /indianapolis-12u page. Indiana only. */
export const INDY_METRO_COUNTIES = [
  "Marion",
  "Hamilton",
  "Hendricks",
  "Johnson",
  "Hancock",
  "Boone",
  "Morgan",
  "Shelby",
  "Madison",
] as const;

export const INDY_AGE_GROUP = "12U";
/** Most Needs shown on the page. */
export const INDY_NEEDS_LIMIT = 5;

const metroKeys = new Set<string>(INDY_METRO_COUNTIES.map((name) => normalizeCountyName(name)));

/** True for "Marion", "Marion County", and "marion co." in Indiana. Never for another state. */
export function isIndyMetroCounty(state: string, county: string | null): boolean {
  if (state.trim().toUpperCase() !== "IN" || !county) return false;
  return metroKeys.has(normalizeCountyName(county));
}

/**
 * Factual line only. Do not add a Perfect Game logo — permission is still pending.
 * The homepage and /indianapolis-12u both render this exact sentence.
 */
export const PERFECT_GAME_FACT =
  "Perfect Game has been sharing Player Pool with teams registered for their 2027 events.";

/** Every open 12U Need in the Indianapolis metro, including ones past the on-page card limit. */
export function countIndianapolis12uNeeds(needs: readonly PublicNeed[]): number {
  return needs.filter((need) => need.ageGroup === INDY_AGE_GROUP && isIndyMetroCounty(need.state, need.county)).length;
}

/**
 * Live badge for the Indianapolis 12U hero. A positive count is the real total.
 * Zero stays honest and reads as an opening, never as a fake number or an empty room.
 */
export function indyOpenCountLabel(total: number): string {
  const count = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  if (count === 0) return "No open 12U needs yet — be the first one parents see";
  return count === 1
    ? "1 open 12U need in Indianapolis right now"
    : count + " open 12U needs in Indianapolis right now";
}

/**
 * The open 12U Needs in the Indianapolis metro, soonest start first, at most INDY_NEEDS_LIMIT.
 * Takes the same PublicNeed rows the public board shows, so no team, coach, or contact detail is here.
 */
export function selectIndianapolis12uNeeds(needs: readonly PublicNeed[], limit = INDY_NEEDS_LIMIT): PublicNeed[] {
  return needs
    .filter((need) => need.ageGroup === INDY_AGE_GROUP && isIndyMetroCounty(need.state, need.county))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn))
    .slice(0, limit);
}

/** Visible FAQ and the FAQPage JSON-LD both come from this list, so they cannot drift apart. */
export const INDY_FAQ: readonly { question: string; answer: string }[] = [
  {
    question: "Which areas does this cover?",
    answer:
      "The Indianapolis metro — Marion, Hamilton, Hendricks, Johnson, Hancock, Boone, Morgan, Shelby, and Madison counties — and Player Pool is live across Indiana, Illinois, and Ohio for ages 8U–17U. This page focuses on 12U; the board covers every age group.",
  },
  {
    question: "My player just wants to sub. Is that OK?",
    answer:
      "Yes — that's half of what Player Pool is for. List them as available for pickup weekends and coaches who need one more for a tournament can find them.",
  },
  {
    question: "We're still filling our spring roster. Can we post that?",
    answer:
      "Yes. Post the open spot with your dates and what you're looking for, or search listed 12U players in your county. If you'd rather not write it up, we'll post it for you free — you just OK the wording.",
  },
  {
    question: "Is my player's name shown?",
    answer:
      "No. Players appear as a Player # with positions, level, and county. No name, town, school, email, or phone number is ever shown.",
  },
  {
    question: "Who can post an open spot?",
    answer:
      "Coaches we approve by hand. Approval means we checked they're a real coach — it is not a background check, and parents should always check a team themselves before meeting.",
  },
  {
    question: "What does it cost?",
    answer:
      "Coaches: free. Parents: free during the launch for the first 100 players; after that $25 a season or $60 a year, no automatic renewal.",
  },
];

export function indyFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: INDY_FAQ.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** JSON for a script tag: "<" is escaped so page text can never close the tag. */
export function jsonLdScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
