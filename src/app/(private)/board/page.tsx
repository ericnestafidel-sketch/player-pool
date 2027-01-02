import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { NeedsTicker } from "@/components/needs-ticker";
import { BoardStateFilter } from "@/components/board-state-filter";
import { BoardStatus } from "@/components/board-status";
import { HowApplyingWorks } from "@/components/how-applying-works";
import { RequestMetroSection, metroFormStatus } from "@/components/request-metro";
import { BoardStickyCta } from "@/components/board-sticky-cta";
import { NeedCard } from "@/components/need-card";
import { NightBoard } from "@/components/night-board";
import { PublicNeedCard } from "@/components/public-need-card";
import {
  boardGate,
  canPostBoard,
  listBoardPosts,
  countOpenNeeds,
  listPublicNeeds,
  markNeedAlertsRead,
  parseStateFilter,
  stateFilterLabel,
  visibleBoardPosts,
  type BoardPostView,
  type PublicStateFilter,
} from "@/lib/board";
import { INACTIVE_NEED_DAYS } from "@/lib/board-rules";
import type { NeedSummaryData } from "@/components/need-summary";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { BOARD_TITLE, boardIndexDescription, publicMetadata } from "@/lib/seo";
import { showBoardStickyCta } from "@/lib/board-sticky";
import { countParentPlayers } from "@/lib/player-store";
import { getRequestViewer } from "@/lib/viewer";

export function boardPageMetadata(openCount: number): Metadata {
  return publicMetadata({
    title: "Coach Needs Board",
    absoluteTitle: BOARD_TITLE,
    description: boardIndexDescription(openCount),
    path: "/board",
  });
}

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return boardPageMetadata(await countOpenNeeds());
}

function BoardFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <BreadcrumbJsonLd path="/board" />
      {children}
    </>
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BoardPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <Suspense fallback={null}>
        <NeedsTicker />
      </Suspense>
      <Suspense
        fallback={
          <main className="night-board">
            <div className="c-wrap">
              <p>Loading…</p>
            </div>
          </main>
        }
      >
        <Board searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** List cards stay county and state only. Team name and coach details are not passed through. */
function needSummary(post: BoardPostView): NeedSummaryData {
  return {
    ageGroup: post.ageGroup,
    positions: post.positions,
    skillLevels: post.skillLevels,
    county: post.county,
    state: post.state,
    eventName: post.eventName,
    startsOn: post.startsOn,
    endsOn: post.endsOn,
    playersNeeded: post.playersNeeded,
    closesOn: post.closesOn,
    needState: post.needState,
    pickupEvent: post.pickupEvent,
  };
}

function emptyOpenMessage(filter: PublicStateFilter, signedIn: boolean): string {
  const where = filter ? " in " + stateFilterLabel(filter) : "";
  if (signedIn && !filter) {
    return "No open needs right now. A need leaves the board after its close date or its end date.";
  }
  return "No open needs right now" + where + ". Check back soon.";
}

async function Board({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) return <PublicBoard searchParams={searchParams} />;
  if (boardGate(viewer) !== "ok") {
    const params = await searchParams;
    const stickyCta = showBoardStickyCta({ viewer });
    return (
      <BoardFrame>
        <BoardStatus viewer={viewer} />
        <div className="wrap request-metro-below">
          <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-board-heading" />
        </div>
        {stickyCta ? <BoardStickyCta /> : null}
      </BoardFrame>
    );
  }
  if (viewer.role === "parent") await markNeedAlertsRead(viewer.userId);
  const parentListingCount = viewer.role === "parent" ? await countParentPlayers(viewer.userId) : 0;
  const stickyCta = showBoardStickyCta({ viewer, parentListingCount });
  const [posts, params] = await Promise.all([listBoardPosts(viewer), searchParams]);
  const filter = parseStateFilter(params.state);
  const metroStatus = metroFormStatus(params.metro);
  const visible = visibleBoardPosts(posts, filter);
  const openPosts = visible.filter((post) => post.needState === "open");
  const inactivePosts = visible.filter((post) => post.needState !== "open");
  const audience = viewer.role === "parent" ? "parent" : "other";
  return (
    <BoardFrame>
    <NightBoard
      openCount={openPosts.filter((post) => !post.pickupEvent).length}
      canPost={canPostBoard(viewer)}
      openNeeds={openPosts}
      footer={<HowApplyingWorks />}
    >
      <BoardStateFilter selected={filter} />
      {openPosts.length === 0 ? (
        <p className="night-empty">{emptyOpenMessage(filter, true)}</p>
      ) : (
        <div className="night-stack">
          {openPosts.map((post) => (
            <NeedCard
              key={post.id}
              id={post.id}
              mine={post.mine}
              notes={post.notes}
              audience={audience}
              need={needSummary(post)}
            />
          ))}
        </div>
      )}
      {inactivePosts.length > 0 ? (
        <section className="night-closed" aria-labelledby="filled-needs">
          <h2 id="filled-needs">Filled and closed</h2>
          <p className="night-closed-lead">
            These needs were filled or closed. They stay on the board for {INACTIVE_NEED_DAYS} days and are not
            open for applications.
          </p>
          <div className="night-stack">
            {inactivePosts.map((post) => (
              <NeedCard
                key={post.id}
                id={post.id}
                mine={post.mine}
                notes={post.notes}
                audience={audience}
                need={needSummary(post)}
              />
            ))}
          </div>
        </section>
      ) : null}
    </NightBoard>
    <div className="wrap request-metro-below">
      <RequestMetroSection status={metroStatus} headingId="request-metro-board-heading" />
    </div>
    {stickyCta ? <BoardStickyCta /> : null}
    </BoardFrame>
  );
}

/** Signed-out board: the open Needs with their nine structured fields, and a state filter. */
async function PublicBoard({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const filter = parseStateFilter(params.state);
  const needs = await listPublicNeeds(filter);
  return (
    <BoardFrame>
    <NightBoard
      openCount={needs.filter((need) => !need.pickupEvent).length}
      canPost={false}
      openNeeds={needs}
    >
      <p className="board-hints">
        New here? <Link href="/indianapolis-12u">Indianapolis 12U</Link>,{" "}
        <Link href="/chicago-12u">Chicago 12U</Link>, or <Link href="/cincinnati-12u">Cincinnati 12U</Link>.{" "}
        <Link href="/guest-players">How guest players and subs work</Link>.
      </p>
      <BoardStateFilter selected={filter} />
      {needs.length === 0 ? (
        <p className="night-empty">{emptyOpenMessage(filter, false)}</p>
      ) : (
        <div className="night-stack">
          {needs.map((need, index) => (
            <PublicNeedCard key={index} need={need} />
          ))}
        </div>
      )}
    </NightBoard>
    <div className="wrap request-metro-below">
      <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-board-heading" />
    </div>
    {showBoardStickyCta({ viewer: null }) ? <BoardStickyCta /> : null}
    </BoardFrame>
  );
}
