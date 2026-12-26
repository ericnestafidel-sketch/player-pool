import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { countOpenNeeds } from "@/lib/board";
import { openNeedsCopy } from "@/lib/board-rules";
import { HowApplyingWorks } from "@/components/how-applying-works";
import { RequestMetroSection, metroFormStatus } from "@/components/request-metro";
import { NEARBY_MILES } from "@/lib/county-distance";
import { launchStates } from "@/lib/launch";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { COACH_APPROVAL_WORDING, COACH_PROOF_REQUIREMENT, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";

export const metadata: Metadata = publicMetadata({
  title: "Find players for a travel team",
  description:
    "Search travel baseball players by age, USSSA level, state, and county. Player Pool is free for coaches. Request access, get hand-approved, and message parents about tryouts.",
  path: "/coaches",
});

/** Request-time render so the open-need count is not frozen during the build. */
export const instant = false;

export default async function CoachesPage({
  searchParams,
}: {
  searchParams: Promise<{ metro?: string }>;
}) {
  await connection();
  const [openNeeds, params] = await Promise.all([countOpenNeeds(), searchParams]);
  return (
    <main className="wrap">
      <BreadcrumbJsonLd path="/coaches" />
      <h1>Find players for a travel team</h1>
      <p className="lead">
        Player Pool is launching in Indiana, Illinois, and Ohio first. It is a private list for travel baseball tryouts and pickup weekends.
        Parents list a player as a number, with USSSA level, age group, state, and county. You never see
        a child&apos;s name, town, address, email, or phone.
      </p>
      <p>
        Coaches use Player Pool free. We hand-approve every coach before any profile opens.{" "}
        {COACH_PROOF_REQUIREMENT} {COACH_APPROVAL_WORDING} {FOUNDING_COACH_NOTE}
      </p>
      <h2>Coach Needs Board</h2>
      <p>
        Approved coaches post the age group, positions, USSSA level, county and state, weekend or
        tournament dates, and how many players they need. Anyone can read the open needs. Signing in is
        needed to see a need in full and apply. The board never shows a team, coach, town, or contact
        details. Approved coaches can get an email when a new player within about {NEARBY_MILES} miles
        matches an open Need they posted. That email shows only age group, position, skill level, and county.
      </p>
      <p>
        <Link className="btn navy" href="/board">
          View the board
        </Link>
      </p>
      <p className="open-needs-count">{openNeedsCopy(openNeeds, launchStates())}</p>
      <HowApplyingWorks />
      <h2>What you can search</h2>
      <ul>
        <li>Age group and positions</li>
        <li>USSSA skill level, including players who list two levels</li>
        <li>State and county only</li>
        <li>Weekend availability for a sub or a tryout</li>
      </ul>
      <p>
        <Link className="btn gold" href="/coach/sign-up">
          Create a coach account
        </Link>
      </p>
      <p className="meta">
        Read <Link href="/coaches/how-approval-works">how approval works</Link> and the{" "}
        <Link href="/conduct">Coach Code of Conduct</Link> before you apply. Parents see pricing on the{" "}
        <Link href="/pricing">pricing page</Link>. See how it works for an{" "}
        <Link href="/indianapolis-12u">Indianapolis 12U team looking for a sub or an open spot</Link>.
      </p>
      <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-coaches-heading" />
    </main>
  );
}
