import { readFileSync } from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ParentSignupFlow } from "@/components/parent-signup-flow";
import { COACH_APPROVAL_WORDING, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";
import { PlayerSignupUnavailable } from "@/components/player-signup-gate";
import { countOpenNeeds } from "@/lib/board";
import { loadParentSignupDraft } from "@/app/(private)/sign-up/actions";
import { attributionFromSearch, listingFromSearch } from "@/lib/parent-draft-screen1";
import { PICKUP_EVENT } from "@/lib/cooperstown-pickup";
import { playerSignupStatus } from "@/lib/signup-access";
import { countParentPlayers } from "@/lib/player-store";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";
import { clerkConfigured, getRequestViewer, homeFor, usesParentArea } from "@/lib/viewer";
import { AlreadyOpenBanner } from "@/components/already-open-banner";

export const metadata: Metadata = {
  title: "List a player",
  robots: { index: false, follow: false },
};

type SignUpSearch = {
  redirect_url?: string | string[];
  draft?: string | string[];
  [key: string]: string | string[] | undefined;
};

export default function ParentSignUpPage({
  searchParams,
}: {
  searchParams: Promise<SignUpSearch>;
}) {
  return (
    <Suspense fallback={<main className="draft-preview">Loading…</main>}>
      <ParentSignUp searchParams={searchParams} />
    </Suspense>
  );
}

async function ParentSignUp({ searchParams }: { searchParams: Promise<SignUpSearch> }) {
  await connection();
  const query = await searchParams;
  const signupStatus = await playerSignupStatus();
  if (signupStatus !== "open") {
    const viewer = await getRequestViewer();
    if (viewer?.role === "admin" || viewer?.role === "parent") redirect("/parent");
    if (viewer && (viewer.role === "coach" || viewer.signupIntent === "coach")) redirect(homeFor(viewer));
    return <PlayerSignupUnavailable status={signupStatus} />;
  }
  const viewer = clerkConfigured() ? await getRequestViewer() : null;
  if (viewer) {
    if (viewer.role === "coach" || viewer.signupIntent === "coach") redirect(homeFor(viewer));
    if (usesParentArea(viewer) || viewer.role === null) {
      if (viewer.role === "parent" || viewer.role === "admin") {
        const count = await countParentPlayers(viewer.userId);
        if (count > 0) redirect("/parent");
      }
    } else {
      redirect(homeFor(viewer));
    }
  }
  const draftToken = Array.isArray(query.draft) ? query.draft[0] : query.draft;
  const [openNeeds, serverDraft, initialFreeSpots] = await Promise.all([
    countOpenNeeds(),
    loadParentSignupDraft(draftToken),
    freeSeasonSpotsRemaining(),
  ]);
  return (
    <>
      <AlreadyOpenBanner open={query.open} role="parent" />
      <ParentSignupFlow
        openNeeds={openNeeds}
        initialFreeSpots={initialFreeSpots}
        initialAttribution={attributionFromSearch(query)}
        initialListing={listingFromSearch(query) || (serverDraft?.listing === PICKUP_EVENT ? PICKUP_EVENT : "")}
        clerkReady={clerkConfigured()}
        signedIn={Boolean(viewer)}
        serverDraft={serverDraft}
        termsSource={readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8")}
      />
      <p className="meta">{COACH_APPROVAL_WORDING} {FOUNDING_COACH_NOTE}</p>
      <p className="signup-coach draft-signup-links">
        <Link href="/coach/apply">Coach? Create a coach account</Link>
      </p>
      <p className="signup-coach draft-signup-links">
        Already listed a player? <Link href="/sign-in">Sign in</Link>
      </p>
    </>
  );
}
