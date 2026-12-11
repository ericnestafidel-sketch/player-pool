import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ALREADY_ON_PLAYER_POOL } from "@/lib/referral-rules";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "You're already on Player Pool",
  robots: { index: false, follow: false },
};

export default function AlreadyOnPlayerPoolPage() {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Already />
    </Suspense>
  );
}

async function Already() {
  await connection();
  const viewer = await getRequestViewer();
  const href =
    viewer?.role === "coach" ? (viewer.coachStatus === "approved" ? "/coach/search" : "/coach/pending") : "/sign-in";
  const label = viewer?.role === "coach" ? "Go to your coach account" : "Sign in";
  return (
    <main className="form-wrap">
      <h1>{"You're already on Player Pool"}</h1>
      <p className="lead">{ALREADY_ON_PLAYER_POOL}</p>
      <Link className="btn navy" href={href}>
        {label}
      </Link>
    </main>
  );
}
