import { SignUp } from "@clerk/nextjs";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CoachSetupChecklist } from "@/components/coach-setup-checklist";
import { ALREADY_ON_PLAYER_POOL } from "@/lib/referral-rules";
import { clerkConfigured } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach account",
  robots: { index: false, follow: false },
};

export default function CoachAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  return (
    <Suspense fallback={<main className="coach-signup">Loading…</main>}>
      <CoachAccount searchParams={searchParams} />
    </Suspense>
  );
}

async function CoachAccount({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  await connection();
  const query = await searchParams;
  const fromInvite = query.invite === "1";
  if (!clerkConfigured()) {
    return (
      <main className="coach-signup">
        <div className="auth-wrap">
          <h1>Create a coach account</h1>
          <CoachSetupChecklist step={1} />
          <p className="lead">Clerk keys are required before a coach account can be created.</p>
        </div>
      </main>
    );
  }
  return (
    <main className="coach-signup">
      <div className="auth-wrap">
        <h1>Create a coach account</h1>
        <CoachSetupChecklist step={1} />
        <p className="lead">
          This account is for coaches. After it exists, the next step is sending team details for
          review. You will not see players until you are approved.{" "}
          <Link href="/coaches/how-approval-works">How approval works</Link>.
        </p>
        {fromInvite ? (
          <p className="meta">
            <Link href="/sign-in">{ALREADY_ON_PLAYER_POOL}</Link>
          </p>
        ) : null}
        <Suspense fallback={<p className="lead">Loading…</p>}>
          <SignUp
            routing="path"
            path="/coach/sign-up"
            signInUrl="/sign-in"
            forceRedirectUrl="/coach/signup"
            unsafeMetadata={{ signupIntent: "coach" }}
          />
        </Suspense>
      </div>
    </main>
  );
}
