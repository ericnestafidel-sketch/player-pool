import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { IndyNightHero } from "@/components/indy-night-hero";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import {
  Indy12uNeeds,
  INDY_COACH_SIGNUP_HREF,
  INDY_PARENT_SIGNUP_HREF,
} from "@/components/indy-12u-needs";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { COACH_APPROVAL_WORDING, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";
import { listPublicNeeds } from "@/lib/board";
import {
  countIndianapolis12uNeeds,
  INDY_FAQ,
  indyFaqJsonLd,
  jsonLdScript,
  PERFECT_GAME_FACT,
  selectIndianapolis12uNeeds,
} from "@/lib/indy-12u";
import { publicMetadata } from "@/lib/seo";
import { playerSignupStatus } from "@/lib/signup-access";

export const metadata: Metadata = publicMetadata({
  title: "Indianapolis 12U Baseball",
  absoluteTitle: "Indianapolis 12U Baseball — Find a Sub or Fill an Open Spot | Player Pool",
  description:
    "Need a 12U player in the Indianapolis area, or have a player looking for a team or a few tournaments? Player Pool connects travel coaches and families — free for coaches, no names or phone numbers shared.",
  path: "/indianapolis-12u",
});

/** Request-time render so the live Needs are not frozen during the build. */
export const instant = false;

export default async function Indianapolis12uPage() {
  await connection();
  const [indianaOpen, signupStatus] = await Promise.all([listPublicNeeds("IN"), playerSignupStatus()]);
  const needs = selectIndianapolis12uNeeds(indianaOpen);
  const openCount = countIndianapolis12uNeeds(indianaOpen);
  return (
    <main>
      <BreadcrumbJsonLd path="/indianapolis-12u" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(indyFaqJsonLd()) }} />
      <IndyNightHero openCount={openCount}>
        <Indy12uNeeds needs={needs} signupStatus={signupStatus} />
      </IndyNightHero>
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
          <Link className="btn gold" href={INDY_COACH_SIGNUP_HREF}>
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
          <PlayerSignupCallToAction href={INDY_PARENT_SIGNUP_HREF} status={signupStatus}>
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
          Coaches post and search free — always. Parents: listing is free during our launch for the first
          100 players (Spring 2027 season). After that, a <Link href="/pricing">season listing</Link> is
          $25, or $60 for 12 months from activation. No automatic renewal, ever.
        </p>
      </section>

      <section className="faq-list">
        <h2>FAQ</h2>
        {INDY_FAQ.map((item) => (
          <div key={item.question}>
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
          </div>
        ))}
      </section>

      <section>
        <p className="cta-row">
          <Link className="btn gold" href="/board?state=IN">
            See who&apos;s looking in Indiana
          </Link>
        </p>
        <p>Coaches: post your open spot free. Parents: list your player as a Player #.</p>
        <p className="meta">{PERFECT_GAME_FACT}</p>
      </section>
      </div>
    </main>
  );
}
