import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CoachSetupChecklist } from "@/components/coach-setup-checklist";
import { CoachSignupForm } from "@/components/coach-signup-form";
import { getDb } from "@/db";
import { ALREADY_ON_PLAYER_POOL } from "@/lib/referral-rules";
import { clerkConfigured, getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coaches: request access",
  robots: { index: false, follow: false },
};

export default function CoachSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <CoachSignup searchParams={searchParams} />
    </Suspense>
  );
}

function Requirements() {
  return (
    <div className="req-box">
      <strong>What we require</strong>
      <ul>
        <li>
          At least one of: a team website, USSSA or other league listing, team social page, tournament
          roster link, or a request for a short call with our staff
        </li>
        <li>
          A reference is optional. Staff may ask for one before approval (another coach, director, or
          parent from your current or recent team)
        </li>
        <li>
          Agreement to the <Link href="/conduct">Coach Code of Conduct</Link> and Terms
        </li>
        <li>
          Review by our experienced baseball staff, usually within 24–48 hours.{" "}
          <Link href="/coaches/how-approval-works">How approval works</Link>
        </li>
      </ul>
    </div>
  );
}

async function CoachSignup({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  await connection();
  const query = await searchParams;
  const fromInvite = query.invite === "1";
  if (!clerkConfigured()) {
    return (
      <main className="form-wrap">
        <h1>Coaches: request access</h1>
        <p className="lead">
          Player Pool is free for coaches. Every coach is reviewed and approved by our experienced
          baseball staff. Profiles stay hidden until then.
        </p>
        <Requirements />
        <p>Create-account is waiting on Clerk keys. Nothing is stored yet.</p>
      </main>
    );
  }
  const viewer = await getRequestViewer();
  if (!viewer) {
    return (
      <main className="form-wrap">
        <h1>Coaches: request access</h1>
        <CoachSetupChecklist step={1} />
        <p className="lead">
          Player Pool is free for coaches. Create a coach account, then send one proof of coaching.
          Every coach is reviewed and approved by hand. Staff may ask for a reference. You cannot see
          players while the request is pending.
        </p>
        <Requirements />
        <Link className="btn gold" href="/coach/sign-up">
          Create coach account
        </Link>
        {fromInvite ? (
          <p className="meta">
            <Link href="/sign-in">{ALREADY_ON_PLAYER_POOL}</Link>
          </p>
        ) : null}
      </main>
    );
  }
  if (viewer.role === "admin") redirect("/admin");
  if (viewer.role === "parent" || viewer.signupIntent === "parent") {
    return (
      <main className="form-wrap">
        <h1>This login is a parent account</h1>
        <p className="lead">
          Parents list players. Coaches need a separate login. A parent account cannot be switched
          into coach access.
        </p>
        <Link className="btn navy" href="/parent">
          Go to your players
        </Link>
      </main>
    );
  }
  if (viewer.role === "coach") {
    if (fromInvite) {
      return (
        <main className="form-wrap">
          <h1>{"You're already on Player Pool"}</h1>
          <p className="lead">{ALREADY_ON_PLAYER_POOL}</p>
          <Link className="btn navy" href={viewer.coachStatus === "approved" ? "/coach/search" : "/coach/pending"}>
            Go to your coach account
          </Link>
        </main>
      );
    }
    redirect(viewer.coachStatus === "approved" ? "/coach/search" : "/coach/pending");
  }
  if (!getDb()) {
    return (
      <main className="form-wrap">
        <h1>Coaches: request access</h1>
        <Requirements />
        <p>The database is not connected yet, so this request cannot be saved.</p>
      </main>
    );
  }
  return (
    <main className="form-wrap">
      <h1>Finish coach application</h1>
      <CoachSetupChecklist step={2} />
      <p className="lead">
        You already chose a coach account. Fill in the details and the conduct boxes, then submit. A
        reference is optional; staff may ask for one before approval. Review is usually within 24–48
        hours. The Coach Needs Board unlocks after approval.
      </p>
      <CoachSignupForm />
    </main>
  );
}
