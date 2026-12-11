import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BoardStateFilter } from "@/components/board-state-filter";
import { BoardStatus } from "@/components/board-status";
import { HowApplyingWorks } from "@/components/how-applying-works";
import { NeedCard } from "@/components/need-card";
import { NightBoard } from "@/components/night-board";
import { PublicNeedCard } from "@/components/public-need-card";
import {
  boardGate,
  canPostBoard,
  listBoardPosts,
  listPublicNeeds,
  markNeedAlertsRead,
  parseStateFilter,
  stateFilterLabel,
  type BoardPostView,
  type PublicStateFilter,
} from "@/lib/board";
import { INACTIVE_NEED_DAYS } from "@/lib/board-rules";
import type { NeedSummaryData } from "@/components/need-summary";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach needs",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BoardPage({ searchParams }: { searchParams: SearchParams }) {
  return (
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
  if (boardGate(viewer) !== "ok") return <BoardStatus viewer={viewer} />;
  if (viewer.role === "parent") await markNeedAlertsRead(viewer.userId);
  const [posts, params] = await Promise.all([listBoardPosts(viewer), searchParams]);
  const filter = parseStateFilter(params.state);
  const visible = filter ? posts.filter((post) => post.state === filter) : posts;
  const openPosts = visible.filter((post) => post.needState === "open");
  const inactivePosts = visible.filter((post) => post.needState !== "open");
  const audience = viewer.role === "parent" ? "parent" : "other";
  return (
    <NightBoard openCount={openPosts.length} canPost={canPostBoard(viewer)} footer={<HowApplyingWorks />}>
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
  );
}

/** Signed-out board: the open Needs with their nine structured fields, and a state filter. */
async function PublicBoard({ searchParams }: { searchParams: SearchParams }) {
  const filter = parseStateFilter((await searchParams).state);
  const needs = await listPublicNeeds(filter);
  return (
    <NightBoard openCount={needs.length} canPost={false}>
      <p className="board-hints">
        New here? <Link href="/indianapolis-12u">How Player Pool works for Indianapolis 12U</Link>.{" "}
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
  );
}
