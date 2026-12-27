import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BoardForm } from "@/components/board-form";
import { BoardStatus } from "@/components/board-status";
import { canPostBoard } from "@/lib/board";
import { viewerIsPickupCoach } from "@/lib/cooperstown-pickup-store";
import { NEARBY_MILES } from "@/lib/county-distance";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Post a need",
  robots: { index: false, follow: false },
};

export default function NewBoardPostPage() {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <NewPost />
    </Suspense>
  );
}

async function NewPost() {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!canPostBoard(viewer)) return <BoardStatus viewer={viewer} />;
  const pickupCoach = await viewerIsPickupCoach(viewer.userId);
  return (
    <main className="form-wrap">
      <p className="meta">
        <Link href="/board">Coach needs</Link>
      </p>
      <h1>Post a need</h1>
      <p className="lead">
        County and state only. Notes cannot include a town or city name, an email, a phone number, or a link.
        Skill level is optional. Parents message you in the app. We email you when a new player within about{" "}
        {NEARBY_MILES} miles matches this open Need on age group and position, and on skill level if you set one.
        You can turn those emails off in your coach profile.
      </p>
      <BoardForm action="create" pickupCoach={pickupCoach} />
    </main>
  );
}
