import Image from "next/image";
import Link from "next/link";
import { SamplePlayerCard } from "@/components/sample-player-card";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { openNeedsCopy } from "@/lib/board-rules";
import { PERFECT_GAME_FACT } from "@/lib/indy-12u";
import { withRedirect } from "@/lib/redirects";
import type { PlayerSignupStatus } from "@/lib/signup-access";

/**
 * Homepage hero. `openNeeds` is the live database count from countOpenNeeds — this component
 * never invents a number. Zero uses the honest empty line from openNeedsCopy.
 */
export function HomeHero({
  openNeeds,
  states,
  signupStatus,
}: {
  openNeeds: number;
  states: string[];
  signupStatus: PlayerSignupStatus;
}) {
  return (
    <section className="hero">
      <Image
        className="hero-logo"
        src="/player-pool-logo.png"
        alt="Player Pool travel baseball logo"
        width={192}
        height={192}
        priority
      />
      <div className="hero-layout">
        <div className="hero-copy">
          <h1>Get your player seen by travel coaches</h1>
          <p>
            Parents list their player in a private pool that approved travel coaches search by age, position,
            USSSA level, state, and county. Player Pool is launching in Indiana, Illinois, and Ohio first.
          </p>
          <p className="hero-privacy">No names, no addresses, no phone numbers shown.</p>
          <div className="hero-ctas">
            <PlayerSignupCallToAction href={withRedirect("/sign-up", "/parent/player/new")} status={signupStatus}>
              List my player
            </PlayerSignupCallToAction>
            <Link className="btn ghost" href="/coaches">
              I&apos;m a coach — request access
            </Link>
          </div>
          <p className="hero-proof" role="status">
            <span className="hero-proof-count">{openNeedsCopy(openNeeds, states)}</span>
            <Link href="/board">See the Coach Needs Board</Link>
          </p>
          <p className="hero-pg">{PERFECT_GAME_FACT}</p>
        </div>
        <SamplePlayerCard />
      </div>
    </section>
  );
}
