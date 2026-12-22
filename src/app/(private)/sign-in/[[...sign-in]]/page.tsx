import { SignIn } from "@clerk/nextjs";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { coachExtendPath, safeRedirectPath, withRedirect } from "@/lib/redirects";
import { parentPostAuthPath } from "@/lib/parent-nudge";
import { clerkConfigured, getRequestViewer, homeFor, usesParentArea } from "@/lib/viewer";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect_url?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<main className="auth-wrap">Loading…</main>}>
      <SignInGate searchParams={searchParams} />
    </Suspense>
  );
}

async function SignInGate({
  searchParams,
}: {
  searchParams: Promise<{ redirect_url?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const destination = safeRedirectPath(params.redirect_url);
  if (!clerkConfigured()) {
    return (
      <main className="form-wrap">
        <h1>Sign in</h1>
        <p className="lead">
          Sign-in needs Clerk keys from the Vercel Marketplace. Add them, then redeploy. Until then,
          player pages stay closed.
        </p>
      </main>
    );
  }
  const viewer = await getRequestViewer();
  if (viewer) {
    const canOpenBoard =
      destination === "/board" &&
      (usesParentArea(viewer) || (viewer.role === "coach" && viewer.coachStatus === "approved"));
    if (canOpenBoard) redirect("/board");
    const { draftResumeToken } = await import("@/lib/draft-store");
    const draft = await draftResumeToken(undefined);
    if (draft) redirect(`/sign-up/verify?draft=${encodeURIComponent(draft)}`);
    const addPlayer = await parentPostAuthPath(viewer, destination);
    if (addPlayer) redirect(addPlayer);
    if (destination && viewer.role === "coach" && coachExtendPath(destination)) redirect(destination);
    if (destination && (usesParentArea(viewer) || viewer.role === null)) redirect(destination);
    redirect(homeFor(viewer));
  }
  return (
    <main className="auth-wrap">
      <h1>Sign in</h1>
      <p className="lead">
        Parents and coaches sign in here. New coaches{" "}
        <Link href="/coach/sign-up">create a coach account</Link>, then send team details for review.
        You will not see players until that application is approved.
      </p>
      <SignIn
        routing="path"
        path="/sign-in"
        signUpUrl={withRedirect("/sign-up", destination ?? "/parent/player/new")}
        fallbackRedirectUrl={destination ?? "/continue"}
      />
    </main>
  );
}
