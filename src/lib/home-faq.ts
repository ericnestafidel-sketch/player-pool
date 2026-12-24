import { launchStateNames } from "@/lib/launch";
import { LAUNCH_FREE_SEASON_SPOTS } from "@/lib/pricing";
import type { FaqItem } from "@/lib/seo";

export type HomeFaqItem = FaqItem & { linkHref?: string; linkLabel?: string };

/** Visible homepage FAQ. FAQPage JSON-LD uses the same question and answer strings. */
export function homeFaqItems(): HomeFaqItem[] {
  return [
    {
      question: "Is Player Pool safe for youth players?",
      answer:
        "Only a parent or guardian creates the account. Kids never sign up. We review applications by hand and may contact a reference. We do not verify identity, run background checks or confirm SafeSport training. Before meeting, call the club directly to confirm the coach's role and safety checks. Founding Coach is an early label only, not a safety check. Messages stay in the app.",
    },
    {
      question: "What ages does Player Pool cover?",
      answer: `Youth baseball players from 8U through 17U in ${launchStateNames("or")}. Whether a player is eligible for a given team or league is up to the parent and the coach.`,
    },
    {
      question: "What location do coaches see?",
      answer: `Players are listed in ${launchStateNames("or")}, by county and state only. A town, street, school, and home address are not collected on the player card.`,
    },
    {
      question: "Who can see a player?",
      answer:
        "Signed-in, hand-approved coaches. A public page, a search engine, and a coach who is still waiting on approval cannot open the profile. How coach approval works.",
      linkHref: "/coaches/how-approval-works",
      linkLabel: "How coach approval works",
    },
    {
      question: "What does it cost?",
      answer: `Coach search is free. The first ${LAUNCH_FREE_SEASON_SPOTS} players get their first season, Spring 2027, free through May 31, 2027, with no payment needed.`,
    },
  ];
}
