import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AlreadyOpenBanner } from "@/components/already-open-banner";
import { CoachApplyAccount, CoachApplyLoading } from "@/components/coach-apply-account";
import { CoachApplyForm } from "@/components/coach-apply-form";
import { CoachSignupAccount } from "@/components/coach-signup-account";
import { CoachSignupSsoCallback } from "@/components/coach-signup-sso-callback";
import { FunnelBeacon } from "@/components/funnel-beacon";
import { draftResumeToken, loadSignupDraft } from "@/lib/draft-store";
import { ALREADY_ON_PLAYER_POOL } from "@/lib/referral-rules";
import { clerkConfigured, getRequestViewer } from "@/lib/viewer";
import { cookies } from "next/headers";
import { PICKUP_INVITE_COOKIE, isPickupInvite } from "@/lib/cooperstown-pickup";
import { coachApplyHref, coachApplySsoCallbackHref, coachApplySubpathKeepsRoute } from "@/lib/coach-apply-path";
import { COACH_TEAM_WEBSITE_OPTIONAL } from "@/lib/coach-signup-code";
import { recordFunnelEvent } from "@/lib/funnel-store";

export const metadata: Metadata = {
  title: "Coach application",
  robots: { index: false, follow: false },
};

type ApplyParams = { apply?: string[] };
type ApplySearch = {
  invite?: string;
  draft?: string;
  notice?: string;
  pickup?: string;
  open?: string;
};

export default function CoachApplyPage({
  params,
  searchParams,
}: {
  params: Promise<ApplyParams>;
  searchParams: Promise<ApplySearch>;
}) {
  return (
    <Suspense fallback={<CoachApplyLoading />}>
      <CoachApply params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CoachApply({
  params,
  searchParams,
}: {
  params: Promise<ApplyParams>;
  searchParams: Promise<ApplySearch>;
}) {
  await connection();
  const [route, query] = await Promise.all([params, searchParams]);
  const steps = route.apply ?? [];
  const rest = steps.filter(Boolean).join("/");
  const pickupInvite =
    isPickupInvite(query.pickup) || isPickupInvite((await cookies()).get(PICKUP_INVITE_COOKIE)?.value);
  const applyPath = pickupInvite ? "/coach/apply?pickup=michael" : "/coach/apply";
  const ssoCallbackPath = coachApplySsoCallbackHref(pickupInvite ? { pickup: "michael" } : query);
  if (rest && !coachApplySubpathKeepsRoute(rest) && rest !== "verify-email-address") {
    redirect(coachApplyHref(query));
  }
  if (!clerkConfigured()) {
    return (
      <main className="coach-signup">
        <div className="auth-wrap">
          <h1>Create a coach account</h1>
          <AlreadyOpenBanner open={query.open} role="coach" />
          <p className="lead">Clerk keys are required before a coach account can be created.</p>
        </div>
      </main>
    );
  }
  if (coachApplySubpathKeepsRoute(rest)) {
    return <CoachSignupSsoCallback applyPath={applyPath} />;
  }
  const leftoverEmailLink = rest === "verify-email-address";
  const fromInvite = query.invite === "1";
  const viewer = await getRequestViewer();
  if (viewer?.role === "admin") redirect("/admin");
  if (viewer?.role === "parent" || viewer?.signupIntent === "parent") {
    return (
      <main className="form-wrap">
        <h1>This login is a parent account</h1>
        <p className="lead">Parents list players. Coaches need a separate login.</p>
        <Link className="btn navy" href="/parent">
          Go to your players
        </Link>
      </main>
    );
  }
  if (viewer?.role === "coach") {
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
  if (!viewer) {
    return (
      <main className="coach-signup">
        <div className="auth-wrap">
          <FunnelBeacon audience="coach" event="start" />
          <FunnelBeacon audience="coach" event="coach_apply_view" />
          <h1>Create a coach account</h1>
          <AlreadyOpenBanner open={query.open} role="coach" />
          <p className="lead">Coach accounts are free. Enter your email for a 6-digit code. No password.</p>
          <p className="meta">
            Next you add team, age group, county, and the Coach Code. {COACH_TEAM_WEBSITE_OPTIONAL} You
            will not see players until you are approved.{" "}
            <Link href="/coaches/how-approval-works">How approval works</Link>.
          </p>
          {fromInvite ? (
            <p className="meta">
              <Link href="/sign-in">{ALREADY_ON_PLAYER_POOL}</Link>
            </p>
          ) : null}
          <CoachApplyAccount>
            <CoachSignupAccount
              applyPath={applyPath}
              ssoCallbackPath={ssoCallbackPath}
              leftoverEmailLink={leftoverEmailLink}
            />
          </CoachApplyAccount>
        </div>
      </main>
    );
  }
  await recordFunnelEvent({
    audience: "coach",
    event: "account_created",
    userId: viewer.userId,
  });
  const saved = await loadSignupDraft({
    audience: "coach",
    token: await draftResumeToken(query.draft),
    userId: viewer.userId,
  });
  const notice =
    query.notice === "emailed"
      ? "We saved this application and emailed you a private link to it."
      : query.notice === "saved"
        ? "We saved this application. The resume email sends when email delivery is configured."
        : query.notice === "error"
          ? "Could not save this application."
          : null;
  return (
    <main className="form-wrap">
      <FunnelBeacon audience="coach" event="dropoff" step="application" />
      <h1>Coach application</h1>
      <p className="lead">
        Team, age group, county, and agreement to the Coach Code and Terms. {COACH_TEAM_WEBSITE_OPTIONAL} We email you either way, usually within 24–48 hours.
        {pickupInvite
          ? " This Cooperstown Pickup invite lets a coach apply from any U.S. state. Approval is still by hand."
          : ""}
      </p>
      {notice ? <p className="meta">{notice}</p> : null}
      <CoachApplyForm draft={saved?.coach} pickupCoach={pickupInvite} />
    </main>
  );
}
