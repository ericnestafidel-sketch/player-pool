import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { playerSignupStatus } from "@/lib/signup-access";
import { COACH_APPROVAL_WORDING, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";
import { LISTED_BY_NUMBER } from "@/lib/safety-copy";

export const metadata: Metadata = publicMetadata({
  title: "How Guest Players and Subs Work in Travel Baseball",
  absoluteTitle: "How Guest Players and Subs Work in Travel Baseball | Player Pool",
  description:
    "What a guest player is, how subbing for another travel team works, and how to find a team that needs one more — or a player who wants a few tournaments, not a full season.",
  path: "/guest-players",
});

/** Request-time render: the parent sign-up button follows the live free-spot status. */
export const instant = false;

export default async function GuestPlayersPage() {
  await connection();
  const signupStatus = await playerSignupStatus();
  return (
    <main className="wrap seo-page">
      <BreadcrumbJsonLd path="/guest-players" />
      <h1>How Guest Players and Subs Work in Travel Baseball</h1>
      <p className="lead">
        A guest player — a sub, a pickup player — is a kid who plays a tournament or a weekend with a team
        that isn&apos;t their regular team. It happens constantly in travel baseball: a roster is short
        because of injury, vacation, or a family conflict, and the coach needs one more player by Saturday.
      </p>
      <p>
        <strong>For parents:</strong> guest playing is how a lot of kids get extra reps without a second
        full-season commitment. Some families do it a few weekends a year; some players guest-play their way
        onto a team they love. On Player Pool, you list your player by number and mark them
        available for pickup weekends. Coaches who need one more can find them by age, position, level, and
        county — and you decide who to talk to. No name, town, school, or phone number is ever shown.
      </p>
      <p>
        <strong>For coaches:</strong> when you&apos;re short a player, post the open spot on the Coach Needs
        Board — age, positions, county, dates — free. Parents whose players are available that weekend apply
        in the app. Or search listed players who&apos;ve marked themselves available for pickup weekends.
        Every coach is <Link href="/coaches">approved by hand</Link> before posting or searching.{" "}
        {COACH_APPROVAL_WORDING} {FOUNDING_COACH_NOTE} {LISTED_BY_NUMBER}
      </p>
      <p>
        <strong>One thing to check first:</strong> guest-player rules vary by league and tournament (USSSA
        and other sanctioning bodies have their own eligibility rules, and some events limit guest players).
        Whether a player is eligible for a particular team or event is the parent&apos;s and coach&apos;s
        responsibility to confirm — Player Pool connects you; it doesn&apos;t verify eligibility.
      </p>
      <p>
        <strong>Ages and areas:</strong> Player Pool covers 8U–17U in Indiana, Illinois, and Ohio.
      </p>
      <div className="cta-row">
        <Link className="btn gold" href="/board">
          See open spots
        </Link>
        <PlayerSignupCallToAction href="/sign-up?ref=seo-guest" status={signupStatus} className="btn navy">
          List your player
        </PlayerSignupCallToAction>
      </div>
      <p>
        Looking in the Indianapolis area? <Link href="/indianapolis-12u">Indianapolis 12U: find a sub or fill an open spot</Link>.
        In Illinois, start with <Link href="/chicago-12u">Chicago 12U</Link>. In Ohio, start with{" "}
        <Link href="/cincinnati-12u">Cincinnati 12U</Link>.
      </p>
    </main>
  );
}
