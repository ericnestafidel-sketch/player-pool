import { connection } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PixelEvent } from "@/components/meta-pixel";
import { BoardForm } from "@/components/board-form";
import { metaPixelId, PIXEL_EVENTS } from "@/lib/meta-pixel";
import { BoardStatus } from "@/components/board-status";
import { NeedSummary, needTitle } from "@/components/need-summary";
import { closePost, extendPost, messageCoach, reportPost } from "@/app/(private)/board/actions";
import { players } from "@/db/schema";
import { getDb } from "@/db";
import { boardGate, canPostBoard, loadBoardPost } from "@/lib/board";
import { loadInviteCard } from "@/lib/referral";
import { coachReferralsEnabled, NEED_POSTED_INVITE_LINE } from "@/lib/referral-rules";
import { formatLongDate } from "@/lib/board-rules";
import { formatPlayerLabel } from "@/lib/safety";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach need",
  robots: { index: false, follow: false },
};

export default function BoardPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    edit?: string;
    reported?: string;
    error?: string;
    posted?: string;
    extended?: string;
    extend?: string;
  }>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Post params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Post({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    edit?: string;
    reported?: string;
    error?: string;
    posted?: string;
    extended?: string;
    extend?: string;
  }>;
}) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (boardGate(viewer) !== "ok") return <BoardStatus viewer={viewer} />;
  const { id } = await params;
  const query = await searchParams;
  const post = await loadBoardPost(viewer, id);
  if (!post) notFound();
  const db = getDb();
  const mine = post.mine && canPostBoard(viewer);
  const showInviteLine = mine && query.posted === "1" && coachReferralsEnabled();
  const invite = showInviteLine ? await loadInviteCard(viewer.userId) : null;
  const parentPlayers =
    viewer.role === "parent" && db
      ? await db
          .select({ id: players.id, publicNumber: players.publicNumber })
          .from(players)
          .where(and(eq(players.parentId, viewer.userId), isNull(players.deletedAt)))
      : [];
  return (
    <main className="form-wrap">
      <p className="meta">
        <Link href="/board">Coach needs</Link>
      </p>
      <h1 className="need-title need-title-detail">{needTitle(post)}</h1>
      <NeedSummary need={post} />
      {mine ? <p className="meta">Team on your post: {post.teamName}</p> : null}
      {query.posted === "1" && metaPixelId() ? (
        <PixelEvent
          storageKey={`pp_fb_coach_need_posted_${post.id}`}
          kind="trackCustom"
          event={PIXEL_EVENTS.coachNeedPosted}
          params={{ age_group: post.ageGroup, county: post.county, state: post.state }}
        />
      ) : null}
      {query.posted === "1" ? (
        <div className="req-box" role="status">
          <strong>Your open spot is live on the board.</strong>
          <p>It closes on {formatLongDate(post.closesOn)}.</p>
        </div>
      ) : null}
      {query.extended === "1" ? (
        <div className="req-box" role="status">
          <strong>This spot now closes on {formatLongDate(post.closesOn)}.</strong>
        </div>
      ) : null}
      {query.extended === "0" ? (
        <p className="meta" role="status">
          This spot already closes on {formatLongDate(post.closesOn)}.
        </p>
      ) : null}
      {query.reported ? <p className="meta">Report sent. We can hide or remove this post.</p> : null}
      {query.extend === "denied" ? (
        <p className="field-error">Only the coach who posted this spot can extend it.</p>
      ) : null}
      {showInviteLine ? (
        <p className="meta">
          {NEED_POSTED_INVITE_LINE}
          {invite ? (
            <>
              {" "}
              <a href={invite.link}>{invite.link}</a>
            </>
          ) : null}
        </p>
      ) : null}
      {query.error ? <p className="field-error">That could not be saved. Check the fields and try again.</p> : null}
      {!mine && viewer.role === "parent" && post.needState === "open" ? (
        <p className="need-apply-cta">
          <a className="btn gold need-apply-btn" href="#apply">
            Apply with a Player #
          </a>
        </p>
      ) : null}
      {post.notes ? <p className="need-note">{post.notes}</p> : null}
      <p className="meta">Coach contact details are not shown. Messages stay in Player Pool.</p>
      {mine && query.edit === "1" ? (
        <BoardForm action="edit" post={post} />
      ) : null}
      {mine ? (
        <div className="roster-actions">
          <Link className="btn navy" href={`/board/${post.id}?edit=1`}>
            Edit
          </Link>
          <form action={extendPost}>
            <input type="hidden" name="postId" value={post.id} />
            <button className="btn gold" type="submit">
              {post.needState === "open" ? "Extend 14 days" : "Repost for 14 days"}
            </button>
          </form>
          <form action={closePost}>
            <input type="hidden" name="postId" value={post.id} />
            <button className="btn btn-outline" type="submit">
              Close post
            </button>
          </form>
        </div>
      ) : null}
      {!mine && viewer.role === "parent" ? (
        <form action={messageCoach} className="section-card" id="apply">
          <h2>Apply</h2>
          <p className="meta">
            Apply with a Player # profile. The team name is not on this page. It appears in your
            message thread after you apply.
          </p>
          <input type="hidden" name="postId" value={post.id} />
          <input type="hidden" name="coachId" value={post.coachId} />
          {parentPlayers.length === 0 ? (
            <p>Add a player before you can apply.</p>
          ) : (
            <>
              <label htmlFor="playerId">Your player</label>
              <select id="playerId" name="playerId" required defaultValue={parentPlayers[0]?.id}>
                {parentPlayers.map((player) => (
                  <option key={player.id} value={player.id}>
                    {formatPlayerLabel(player.publicNumber)}
                  </option>
                ))}
              </select>
              <label htmlFor="message">Note (optional)</label>
              <textarea id="message" name="message" maxLength={2000} rows={4} />
              <button className="btn gold" type="submit">
                Apply
              </button>
            </>
          )}
        </form>
      ) : null}
      {!mine ? (
        <form action={reportPost} className="section-card">
          <h2>Report</h2>
          <input type="hidden" name="postId" value={post.id} />
          <label htmlFor="reason">Reason</label>
          <textarea id="reason" name="reason" required minLength={4} rows={3} />
          <button className="btn btn-outline" type="submit">
            Report
          </button>
        </form>
      ) : null}
    </main>
  );
}
