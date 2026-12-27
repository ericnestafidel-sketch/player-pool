import { connection } from "next/server";
import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CooperstownPickupCard } from "@/components/cooperstown-pickup-card";
import { HomeHero } from "@/components/home-hero";
import { NeededSoon } from "@/components/needed-soon";
import { NeedsTicker } from "@/components/needs-ticker";
import { FaqJsonLd } from "@/components/site-jsonld";
import { countOpenNeeds } from "@/lib/board";
import { livePickupSpotsLeft } from "@/lib/cooperstown-pickup-store";
import { openNeedsCopy } from "@/lib/board-rules";
import { homeFaqItems } from "@/lib/home-faq";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { launchStates } from "@/lib/launch";
import { LAUNCH_FREE_SEASON_SPOTS } from "@/lib/pricing";
import { withRedirect } from "@/lib/redirects";
import { publicMetadata } from "@/lib/seo";
import { playerSignupStatus } from "@/lib/signup-access";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";

export const metadata: Metadata = publicMetadata({
  title: "Find travel baseball players",
  description:
    "Find players for a travel team. Player Pool is launching in Indiana, Illinois, and Ohio first. Parents list a player by number, USSSA level, county, and state. Free for coaches.",
  path: "/",
});

/** Request-time render so the free-spot count is not frozen during the build. */
export const instant = false;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const accountDeleted = (await searchParams)["account-deleted"] === "1";
  const [spotsLeft, openNeeds, signupStatus, pickupSpotsLeft] = await Promise.all([
    freeSeasonSpotsRemaining(),
    countOpenNeeds(),
    playerSignupStatus(),
    livePickupSpotsLeft(),
  ]);
  const faq = homeFaqItems();
  return (
    <>
      <FaqJsonLd items={faq} />
      <Suspense fallback={null}>
        <NeedsTicker />
      </Suspense>
      {accountDeleted ? (
        <p className="status-badge badge-ok" role="status">
          Your account and player profiles have been deleted. Thank you for using Player Pool.
        </p>
      ) : null}
      <Link className="founders" href="/pricing">
        {signupStatus === "full"
          ? "Player sign-ups are full for now, check back soon."
          : `Launch offer: the first ${LAUNCH_FREE_SEASON_SPOTS} players in ${launchStates().join("/")} get their first season, Spring 2027, free through May 31, 2027, no payment needed — ${spotsLeft} of ${LAUNCH_FREE_SEASON_SPOTS} spots left.`}
      </Link>
      <HomeHero openNeeds={openNeeds} states={launchStates()} signupStatus={signupStatus} />
      <CooperstownPickupCard spotsLeft={pickupSpotsLeft} />
      <Suspense fallback={null}>
        <NeededSoon />
      </Suspense>
      <section className="wrap" id="how">
        <h2>How it works</h2>
        <div className="cols">
          <div className="box">
            <h3>For parents</h3>
            <p>
              List your travel baseball player for tryouts in Indiana, Illinois, or Ohio. The profile uses a
              player number, age group, positions, one or two USSSA levels, and the county and state you
              play in. No name, town, address, email, or phone goes on the card coaches see.
            </p>
          </div>
          <div className="box">
            <h3>For coaches</h3>
            <p>
              Search is free after we hand-approve you. Filter for a pickup weekend or a tryout by
              age, USSSA level, state, and county, then message the parent inside Player Pool.{" "}
              <Link href="/coaches">See how coaches request access</Link>.
            </p>
          </div>
        </div>
        <div className="cols">
          <div className="box">
            <div className="num">1</div>
            <h3>Parent signs up</h3>
            <p>Only parents and guardians can create accounts and list a player.</p>
          </div>
          <div className="box">
            <div className="num">2</div>
            <h3>Build the profile</h3>
            <p>
              Age group, positions, USSSA level, state and county, stats, highlight video links, and
              weekend availability for pickup or sub weekends. Your player shows as a number, like
              Player #234 — never by name.
            </p>
          </div>
          <div className="box">
            <div className="num">3</div>
            <h3>Coaches search</h3>
            <p>
              Only hand-approved coaches can see profiles. They filter by age, position,
              level, state, county, status, and available weekends — handy when you need a pickup
              player.
            </p>
          </div>
          <div className="box">
            <div className="num">4</div>
            <h3>Message in the app</h3>
            <p>
              Coaches and parents message each other inside Player Pool. Neither side ever sees the
              other&apos;s email or phone. Approved coaches can also post what they need, and anyone can
              see those posts on the Coach Needs Board.
            </p>
          </div>
        </div>
        <p className="seo-links">
          <Link href="/indianapolis-12u">Indianapolis 12U? Start here.</Link>
          <Link href="/chicago-12u">Chicago 12U</Link>
          <Link href="/cincinnati-12u">Cincinnati 12U</Link>
          <Link href="/guest-players">How guest players and subs work</Link>
        </p>
      </section>
      <section className="safety" id="safety">
        <div className="wrap">
          <h2>Safety first</h2>
          <ul>
            <li>Only parents create accounts — kids never sign up.</li>
            <li>Profiles are visible only to logged-in, hand-approved coaches.</li>
            <li>Players are listed by number (Player #234), never by name. A listing is not anonymous.</li>
            <li>Location shows state and county only — never a town or home address.</li>
            <li>
              No parent or player email or phone is shown. Messages stay inside Player Pool, and
              neither side ever sees the other&apos;s email or phone.
            </li>
            <li>Parents can delete a profile in one click.</li>
            <li>Payments go through Stripe so the site never handles card numbers.</li>
          </ul>
        </div>
      </section>
      <section className="wrap" id="board">
        <h2>Coach Needs Board</h2>
        <p>
          Approved coaches post the age group, positions, USSSA level, county and state, weekend or
          tournament dates, and how many players they need. Anyone can read the open needs. Signing in is
          needed to see a need in full and apply. The board never shows a team, coach, town, or contact
          details.
        </p>
        <p>
          <Link className="btn navy" href="/board">
            View the board
          </Link>
        </p>
        <p className="open-needs-count">{openNeedsCopy(openNeeds, launchStates())}</p>
      </section>
      <section className="wrap faq" id="faq">
        <h2>FAQ</h2>
        {faq.map((item) => (
          <div key={item.question}>
            <h3>{item.question}</h3>
            <p>
              {item.linkLabel && item.linkHref && item.answer.includes(item.linkLabel) ? (
                <>
                  {item.answer.slice(0, item.answer.indexOf(item.linkLabel))}
                  <Link href={item.linkHref}>{item.linkLabel}</Link>
                  {item.answer.slice(item.answer.indexOf(item.linkLabel) + item.linkLabel.length)}
                </>
              ) : (
                item.answer
              )}
            </p>
          </div>
        ))}
      </section>
      <section className="wrap" id="price">
        <h2>First season free</h2>
        <p className="note" style={{ textAlign: "center", maxWidth: 560, margin: "0 auto 20px" }}>
          {signupStatus === "full"
            ? "Player sign-ups are full for now, check back soon."
            : `The first ${LAUNCH_FREE_SEASON_SPOTS} players in Indiana, Illinois, and Ohio get their first season, Spring 2027, free through May 31, 2027. ${spotsLeft} of ${LAUNCH_FREE_SEASON_SPOTS} spots are left. No payment is required. Coaches use Player Pool free after approval.`}
        </p>
        <p className="note" style={{ textAlign: "center", maxWidth: 560, margin: "0 auto 20px" }}>
          Player Pool memberships do not auto-renew. You pay once for the season or period you
          choose and are never charged again unless you choose to.
        </p>
        <p style={{ textAlign: "center" }}>
          <PlayerSignupCallToAction href={withRedirect("/sign-up", "/parent/player/new")} status={signupStatus}>
            List my player
          </PlayerSignupCallToAction>
        </p>
      </section>
    </>
  );
}
