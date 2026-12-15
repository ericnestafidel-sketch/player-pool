import { SignUp } from "@clerk/nextjs";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FunnelBeacon } from "@/components/funnel-beacon";
import { PlayerSignupUnavailable } from "@/components/player-signup-gate";
import { SavePlaceForm } from "@/components/save-place-form";
import { SignupStepOne } from "@/components/signup-step-one";
import { playerSignupStatus } from "@/lib/signup-access";
import { safeRedirectPath, withRedirect } from "@/lib/redirects";
import { parentPostAuthPath } from "@/lib/parent-nudge";
import { clerkConfigured, getRequestViewer, homeFor, usesParentArea } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Parent sign up",
  robots: { index: false, follow: false },
};

type SignUpSearch = { redirect_url?: string | string[]; notice?: string };
type SignUpParams = { "sign-up"?: string[] };

function Agreement() {
  return (
    <p className="signup-terms">
      By continuing you agree to the <Link href="/terms">Terms of Use</Link> and{" "}
      <Link href="/privacy">Privacy Policy</Link>. Parents and guardians, 18 or older.
    </p>
  );
}

function CoachAccountLink() {
  return (
    <p className="signup-coach">
      <Link href="/coach/sign-up">Coach? Create a coach account</Link>
    </p>
  );
}

export default function ParentSignUpPage({
  params,
  searchParams,
}: {
  params: Promise<SignUpParams>;
  searchParams: Promise<SignUpSearch>;
}) {
  return (
    <Suspense fallback={<main className="auth-wrap parent-signup">Loading…</main>}>
      <ParentSignUp params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ParentSignUp({
  params,
  searchParams,
}: {
  params: Promise<SignUpParams>;
  searchParams: Promise<SignUpSearch>;
}) {
  await connection();
  const [route, query] = await Promise.all([params, searchParams]);
  const destination = safeRedirectPath(query.redirect_url) ?? "/parent/player/new";
  const atStart = (route["sign-up"] ?? []).length === 0;
  const signupStatus = await playerSignupStatus();
  if (signupStatus !== "open") {
    const viewer = await getRequestViewer();
    if (viewer?.role === "admin" || viewer?.role === "parent") redirect("/parent");
    if (viewer && (viewer.role === "coach" || viewer.signupIntent === "coach")) redirect(homeFor(viewer));
    return <PlayerSignupUnavailable status={signupStatus} />;
  }
  const placeNotice =
    query.notice === "emailed"
      ? "We emailed you a private link to this sign-up."
      : query.notice === "saved"
        ? "We saved your place. The email sends when email delivery is configured."
        : query.notice === "error"
          ? "Could not save that email."
          : null;
  if (!clerkConfigured()) {
    return (
      <main className="form-wrap">
        <h1>Parent sign up</h1>
        <SignupStepOne />
        <Agreement />
        <p className="lead">
          Accounts need Clerk keys before anyone can sign up. Player profiles stay hidden until then.
        </p>
        <CoachAccountLink />
      </main>
    );
  }
  const viewer = await getRequestViewer();
  if (viewer) {
    if (usesParentArea(viewer) || (viewer.role === null && viewer.signupIntent !== "coach")) {
      const addPlayer = await parentPostAuthPath(viewer, destination);
      redirect(addPlayer ?? destination);
    }
    redirect(homeFor(viewer));
  }
  return (
    <main className={atStart ? "auth-wrap parent-signup parent-signup-start" : "auth-wrap parent-signup"}>
      {atStart ? <FunnelBeacon audience="parent" event="start" /> : null}
      <h1>Parent sign up</h1>
      {atStart ? <SignupStepOne /> : null}
      <Agreement />
      {atStart ? <SavePlaceForm notice={placeNotice} /> : null}
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl={withRedirect("/sign-in", destination)}
        fallbackRedirectUrl={destination}
        unsafeMetadata={{ signupIntent: "parent" }}
      />
      <CoachAccountLink />
    </main>
  );
}
