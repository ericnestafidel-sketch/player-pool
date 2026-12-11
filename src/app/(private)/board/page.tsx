import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BoardStateFilter } from "@/components/board-state-filter";
import { BoardStatus } from "@/components/board-status";
import { HowApplyingWorks } from "@/components/how-applying-works";
import { NeedCard } from "@/components/need-card";
import { PublicNeedCard } from "@/components/public-need-card";
import {
  boardGate,
  canPostBoard,
  listBoardPosts,
  listPublicNeeds,
  markNeedAlertsRead,
  parseStateFilter,
  stateFilterLabel,
} from "@/lib/board";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach needs",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BoardPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Board searchParams={searchParams} />
    </Suspense>
  );
}

async function Board({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) return <PublicBoard searchParams={searchParams} />;
  if (boardGate(viewer) !== "ok") return <BoardStatus viewer={viewer} />;
  if (viewer.role === "parent") await markNeedAlertsRead(viewer.userId);
  const posts = await listBoardPosts(viewer);
  return (
    <main className="form-wrap">
      <h1>Coach needs</h1>
      <p className="lead">
        Approved coaches post the players they need. County and state only. No email, phone, or links.
        Message inside Player Pool.
      </p>
      {canPostBoard(viewer) ? (
        <p>
          <Link className="btn gold" href="/board/new">
            Post a need
          </Link>
        </p>
      ) : null}
      {posts.length === 0 ? (
        <p className="hint">No open needs. A need leaves the board after its close date or its end date.</p>
      ) : (
        <div className="stack">
          {posts.map((post) => (
            <NeedCard
              key={post.id}
              id={post.id}
              mine={post.mine}
              need={post}
            />
          ))}
        </div>
      )}
      <HowApplyingWorks />
    </main>
  );
}

/** Signed-out board: the open Needs with their nine structured fields, and a state filter. */
async function PublicBoard({ searchParams }: { searchParams: SearchParams }) {
  const filter = parseStateFilter((await searchParams)["state"]);
  const needs = await listPublicNeeds(filter);
  const where = filter ? " in " + stateFilterLabel(filter) : "";
  return (
    <main className="form-wrap">
      <h1>Coach needs</h1>
      <p className="lead">
        Approved coaches post the players they need, for ages 8U to 17U in Indiana, Illinois, and Ohio.
        County and state only. Sign in to see a need in full and apply. Messages stay inside Player Pool.
      </p>
      <p className="board-hints">
        New here? <Link href="/indianapolis-12u">How Player Pool works for Indianapolis 12U</Link>.{" "}
        <Link href="/guest-players">How guest players and subs work</Link>.
      </p>
      <BoardStateFilter selected={filter} />
      <p className="open-needs-count" role="status">
        {needs.length === 0
          ? "No open needs right now" + where + ". Check back soon."
          : needs.length + " open " + (needs.length === 1 ? "need" : "needs") + where + " right now."}
      </p>
      {needs.length > 0 ? (
        <div className="stack">
          {needs.map((need, index) => (
            <PublicNeedCard key={index} need={need} />
          ))}
        </div>
      ) : null}
    </main>
  );
}
