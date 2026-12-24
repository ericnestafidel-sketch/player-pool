import type { PublicNeed } from "@/lib/board";
import { normalizeCountyName } from "@/lib/counties";
import { LAUNCH_FREE_SEASON_SPOTS } from "@/lib/pricing";
import type { FaqItem } from "@/lib/seo";

export const CITY_AGE_GROUP = "12U";
export const CITY_NEEDS_LIMIT = 5;

/** Chicago-area counties. Illinois only — Lake County, Indiana is not included. */
export const CHICAGO_COUNTIES = ["Cook", "DuPage", "Lake", "Will", "Kane", "McHenry"] as const;

/** Cincinnati-area counties. Ohio only. Kentucky is not part of this page. */
export const CINCINNATI_COUNTIES = ["Hamilton", "Butler", "Warren", "Clermont"] as const;

export type City12u = {
  id: "chicago" | "cincinnati";
  path: "/chicago-12u" | "/cincinnati-12u";
  city: string;
  state: "IL" | "OH";
  stateName: string;
  counties: readonly string[];
  absoluteTitle: string;
  description: string;
  heroSub: string;
  parentSignupHref: string;
  faq: readonly FaqItem[];
};

/** First 100 players, free through May 31, 2027. Same sentence in the page and the FAQ. */
export function launchCostCopy(): string {
  return `Coaches post and search free — always. Parents: the first ${LAUNCH_FREE_SEASON_SPOTS} players get their first season, Spring 2027, free through May 31, 2027, with no payment needed. No automatic renewal.`;
}

function countyList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function cityFaq(area: string, stateName: string, counties: readonly string[]): FaqItem[] {
  return [
    {
      question: "Which areas does this cover?",
      answer: `${area} — ${countyList(counties)} counties in ${stateName} — and Player Pool is live across Indiana, Illinois, and Ohio for ages 8U–17U. This page focuses on 12U; the board covers every age group.`,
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
        "We review applications by hand and may contact a reference. We do not verify identity, run background checks or confirm SafeSport training. Before meeting, call the club directly to confirm the coach's role and safety checks. Founding Coach is an early label only, not a safety check.",
    },
    {
      question: "What does it cost?",
      answer: launchCostCopy(),
    },
  ];
}

const chicagoSub =
  "Every 12U coach in the Chicago area knows the scramble: two kids are out, the doubleheader starts at noon, and you're texting everyone you know to find one more player. And plenty of 12U players want to play a few tournaments without signing up for a full travel season. Player Pool connects the two. Coaches post open spots free. Parents list their player by number — no name, no town, no phone number shared.";

const cincinnatiSub =
  "Every 12U coach in the Cincinnati area knows the scramble: two kids are out, the doubleheader starts at noon, and you're texting everyone you know to find one more player. And plenty of 12U players want to play a few tournaments without signing up for a full travel season. Player Pool connects the two. Coaches post open spots free. Parents list their player by number — no name, no town, no phone number shared.";

export const CHICAGO_12U: City12u = {
  id: "chicago",
  path: "/chicago-12u",
  city: "Chicago",
  state: "IL",
  stateName: "Illinois",
  counties: CHICAGO_COUNTIES,
  absoluteTitle: "Chicago 12U Baseball — Find a Sub or Fill an Open Spot | Player Pool",
  description:
    "Need a 12U player in the Chicago area (Cook, DuPage, Lake, Will, Kane, and McHenry counties), or have a player looking for a team or a few tournaments? Player Pool connects travel coaches and families in Illinois — free for coaches, no names or phone numbers shared.",
  heroSub: chicagoSub,
  parentSignupHref: "/sign-up?ref=seo-chicago12u",
  faq: cityFaq("The Chicago area", "Illinois", CHICAGO_COUNTIES),
};

export const CINCINNATI_12U: City12u = {
  id: "cincinnati",
  path: "/cincinnati-12u",
  city: "Cincinnati",
  state: "OH",
  stateName: "Ohio",
  counties: CINCINNATI_COUNTIES,
  absoluteTitle: "Cincinnati 12U Baseball — Find a Sub or Fill an Open Spot | Player Pool",
  description:
    "Need a 12U player in the Cincinnati area (Hamilton, Butler, Warren, and Clermont counties in Ohio), or have a player looking for a team or a few tournaments? Player Pool connects travel coaches and families — free for coaches, no names or phone numbers shared.",
  heroSub: cincinnatiSub,
  parentSignupHref: "/sign-up?ref=seo-cincinnati12u",
  faq: cityFaq("The Cincinnati area", "Ohio", CINCINNATI_COUNTIES),
};

export const CITY_COACH_SIGNUP_HREF = "/coach/sign-up";

export function isCityCounty(city: City12u, state: string, county: string | null): boolean {
  if (state.trim().toUpperCase() !== city.state || !county) return false;
  const key = normalizeCountyName(county);
  return city.counties.some((name) => normalizeCountyName(name) === key);
}

export function countCityNeeds(city: City12u, needs: readonly PublicNeed[]): number {
  return needs.filter((need) => need.ageGroup === CITY_AGE_GROUP && isCityCounty(city, need.state, need.county)).length;
}

export function cityOpenCountLabel(city: City12u, total: number): string {
  const count = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  if (count === 0) return "No open 12U needs yet — be the first one parents see";
  return count === 1
    ? `1 open 12U need in ${city.city} right now`
    : `${count} open 12U needs in ${city.city} right now`;
}

export function selectCityNeeds(city: City12u, needs: readonly PublicNeed[], limit = CITY_NEEDS_LIMIT): PublicNeed[] {
  return needs
    .filter((need) => need.ageGroup === CITY_AGE_GROUP && isCityCounty(city, need.state, need.county))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn))
    .slice(0, limit);
}
