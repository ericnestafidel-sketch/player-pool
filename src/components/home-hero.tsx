import Image from "next/image";
import Link from "next/link";
import { SamplePlayerCard } from "@/components/sample-player-card";
import { PerfectGamePartner } from "@/components/perfect-game-partner";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { withRedirect } from "@/lib/redirects";
import type { PlayerSignupStatus } from "@/lib/signup-access";

/** Homepage hero. Open-Needs counts stay on the ticker and the Needed soon link. */
export function HomeHero({ signupStatus }: { signupStatus: PlayerSignupStatus }) {
  return (
    <section className="hero">
      <div className="hero-layout">
        <div className="hero-copy">
          <Image
            className="hero-logo"
            src="/player-pool-logo.png"
            alt="Player Pool travel baseball logo"
            width={192}
            height={192}
            sizes="(max-width: 800px) 88px, 112px"
            fetchPriority="high"
          />
          <h1>Get your player seen by travel coaches</h1>
          <p className="hero-slogan">Need a player? Need a team? Player Pool&apos;s got you.</p>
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
          <p className="hero-proof">
            <Link href="/board">See the Coach Needs Board</Link>
          </p>
          <PerfectGamePartner />
        </div>
        <SamplePlayerCard />
      </div>
    </section>
  );
}
