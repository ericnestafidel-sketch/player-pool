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
  title: "Finish coach application",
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

async function CoachSignup({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  await connection();
  const query = await searchParams;
  const fromInvite = query.invite === "1";
  if (!clerkConfigured()) {
    return (
      <main className="form-wrap">
        <h1>Create a coach account</h1>
        <CoachSetupChecklist step={1} />
        <p className="lead">
          The next step is creating your coach account. That needs Clerk keys, which are not connected
          yet. Nothing is stored.
        </p>
      </main>
    );
  }
  const viewer = await getRequestViewer();
  if (!viewer) redirect(fromInvite ? "/coach/sign-up?invite=1" : "/coach/sign-up");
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
        <h1>Finish coach application</h1>
        <CoachSetupChecklist step={2} />
        <p>The database is not connected yet, so this application cannot be saved.</p>
      </main>
    );
  }
  return (
    <main className="form-wrap">
      <h1>Finish coach application</h1>
      <CoachSetupChecklist step={2} />
      <p className="lead">
        Your coach account is ready. The next step is this application. A reference is optional.
        Review is usually within 24–48 hours, and we email you either way. The Coach Needs Board
        unlocks after approval.
      </p>
      <CoachSignupForm />
    </main>
  );
}
