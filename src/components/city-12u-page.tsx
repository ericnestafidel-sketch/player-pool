import Link from "next/link";
import { NightTrustRow } from "@/components/night-board";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { PublicNeedCard } from "@/components/public-need-card";
import { BreadcrumbJsonLd, FaqJsonLd } from "@/components/site-jsonld";
import type { PublicNeed } from "@/lib/board";
import {
  CITY_COACH_SIGNUP_HREF,
  cityOpenCountLabel,
  launchCostCopy,
  type City12u,
} from "@/lib/city-12u";
import { PERFECT_GAME_FACT } from "@/lib/indy-12u";
import type { PlayerSignupStatus } from "@/lib/signup-access";
import { COACH_APPROVAL_WORDING, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";

/**
 * Chicago and Cincinnati 12U pages. Same pattern as Indianapolis 12U: live public Needs
 * (age, positions, county, state — no team, coach, or town) and launch-phase pricing.
 */
export function City12uPage({
  city,
  needs,
  openCount,
  signupStatus,
}: {
  city: City12u;
  needs: readonly PublicNeed[];
  openCount: number;
  signupStatus: PlayerSignupStatus;
}) {
  const boardHref = `/board?state=${city.state}`;
  const headingId = `${city.id}-open-spots`;
  return (
    <main>
      <BreadcrumbJsonLd path={city.path} />
      <FaqJsonLd items={city.faq} />
      <div className="night-board indy-night">
        <div className="c-wrap">
          <h1>
            {city.city} 12U Baseball: Find a Sub, <span>Fill an Open Spot</span>
          </h1>
          <p className="c-sub">{city.heroSub}</p>
          <p className="a-count" role="status">
            {cityOpenCountLabel(city, openCount)}
          </p>
          <p className="cta-row">
            <Link className="btn indy-night-cta" href={boardHref}>
              See open spots in {city.stateName}
            </Link>
          </p>
          <NightTrustRow />
          <section className="indy-spots" aria-labelledby={headingId}>
            <h2 id={headingId}>Open 12U spots in the {city.city} area</h2>
            {needs.length === 0 ? (
              <div className="section-card indy-empty">
                <p>
                  <strong>No open 12U spots posted in the {city.city} area right now.</strong>
                </p>
                <p>
                  Coaches: post yours free and be the first one parents see. Parents: list your player and
                  coaches searching for a 12U player will find them.
                </p>
                <div className="cta-row">
                  <Link className="btn gold" href={CITY_COACH_SIGNUP_HREF}>
                    Post an open spot free
                  </Link>
                  <PlayerSignupCallToAction href={city.parentSignupHref} status={signupStatus} className="btn navy">
                    List your player
                  </PlayerSignupCallToAction>
                </div>
              </div>
            ) : (
              <>
                <div className="stack">
                  {needs.map((need, index) => (
                    <PublicNeedCard key={index} need={need} listPlayerHref={city.parentSignupHref} />
                  ))}
                </div>
                <p>
                  <Link href={boardHref}>See all open spots in {city.stateName}</Link>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
      <div className="wrap seo-page">
        <section>
          <h2>For coaches — need one more player?</h2>
          <p>
            Post your open spot on the Coach Needs Board: age group, positions, county, and dates. Parents
            whose players fit can apply in the app, and you only see each other&apos;s details after they apply.
            Posting is free, searching the player pool is free, and every coach is{" "}
            <Link href="/coaches">approved by hand</Link> before anything goes live.
          </p>
          <p>
            <strong>Don&apos;t want to write it up?</strong> We&apos;ll post your open spot for you — free, same
            details, you just OK the wording first. Sign up as a coach and tell us what you need.
          </p>
          <p className="cta-row">
            <Link className="btn gold" href={CITY_COACH_SIGNUP_HREF}>
              Post an open spot free
            </Link>
          </p>
        </section>
        <section>
          <h2>For parents — a few tournaments, not a full season?</h2>
          <p>
            Not every kid wants a full travel schedule. Some want to sub a few weekends, guest-play a
            tournament, or find the right team without tryout season pressure. List your player by
            number with positions, level, and county. Approved coaches searching for a 12U player
            can find them — and you decide who to talk to.
          </p>
          <p className="cta-row">
            <PlayerSignupCallToAction href={city.parentSignupHref} status={signupStatus}>
              List your player
            </PlayerSignupCallToAction>
          </p>
          <p>
            New to guest playing? <Link href="/guest-players">How guest players and subs work</Link>.
          </p>
        </section>
        <section>
          <h2>How it works</h2>
          <ol>
            <li>
              <strong>Coaches post an open spot</strong> — age, positions, USSSA level, county, dates. Or
              search listed players by age, position, level, and county.
            </li>
            <li>
              <strong>Parents list a Player #</strong> — positions, level, county, and whether they&apos;re
              looking for a full-time team, pickup weekends, or both.
            </li>
            <li>
              <strong>Apply and message in the app</strong> — a parent applies to an open spot, the team name
              is revealed inside the thread, and everything stays in Player Pool until you choose otherwise.
            </li>
          </ol>
        </section>
        <section>
          <h2>Private by design</h2>
          <p>
            No player names. No towns or schools. No emails or phone numbers shared — location is county and
            state only, and messages stay inside Player Pool. Coaches are approved by hand before they can
            search or post. {COACH_APPROVAL_WORDING} {FOUNDING_COACH_NOTE} A parent sees the team name only after applying, inside the in-app thread.
          </p>
        </section>
        <section>
          <h2>What it costs</h2>
          <p>
            {launchCostCopy()} <Link href="/pricing">Pricing details</Link>.
          </p>
        </section>
        <section className="faq-list">
          <h2>FAQ</h2>
          {city.faq.map((item) => (
            <div key={item.question}>
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </div>
          ))}
        </section>
        <section>
          <p className="cta-row">
            <Link className="btn gold" href={boardHref}>
              See who&apos;s looking in {city.stateName}
            </Link>
          </p>
          <p>Coaches: post your open spot free. Parents: list your player as a Player #.</p>
          <p className="meta">{PERFECT_GAME_FACT}</p>
        </section>
      </div>
    </main>
  );
}
