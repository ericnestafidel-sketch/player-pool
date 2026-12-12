import Link from "next/link";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { PublicNeedCard } from "@/components/public-need-card";
import type { PublicNeed } from "@/lib/board";
import type { PlayerSignupStatus } from "@/lib/signup-access";

export const INDY_PARENT_SIGNUP_HREF = "/sign-up?ref=seo-indy12u";
export const INDY_COACH_SIGNUP_HREF = "/coach/sign-up";

/**
 * Live open 12U Needs for the Indianapolis metro, or an honest empty state. Real Needs only: this
 * component never invents a Need or a count. Cards are the public board's cards (nine fields, county
 * and state only, no team or coach).
 */
export function Indy12uNeeds({
  needs,
  signupStatus,
}: {
  needs: readonly PublicNeed[];
  signupStatus: PlayerSignupStatus;
}) {
  return (
    <section className="indy-spots" aria-labelledby="indy-open-spots">
      <h2 id="indy-open-spots">Open 12U spots in the Indianapolis area</h2>
      {needs.length === 0 ? (
        <div className="section-card indy-empty">
          <p>
            <strong>No open 12U spots posted in the Indianapolis area right now.</strong>
          </p>
          <p>
            Coaches: post yours free and be the first one parents see. Parents: list your player and
            coaches searching for a 12U player will find them.
          </p>
          <div className="cta-row">
            <Link className="btn gold" href={INDY_COACH_SIGNUP_HREF}>
              Post an open spot free
            </Link>
            <PlayerSignupCallToAction href={INDY_PARENT_SIGNUP_HREF} status={signupStatus} className="btn navy">
              List your player
            </PlayerSignupCallToAction>
          </div>
        </div>
      ) : (
        <>
          <div className="stack">
            {needs.map((need, index) => (
              <PublicNeedCard key={index} need={need} listPlayerHref={INDY_PARENT_SIGNUP_HREF} />
            ))}
          </div>
          <p>
            <Link href="/board?state=IN">See all open spots in Indiana</Link>
          </p>
        </>
      )}
    </section>
  );
}
