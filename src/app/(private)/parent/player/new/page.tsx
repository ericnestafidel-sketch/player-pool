import { connection } from "next/server";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PlayerForm } from "@/components/player-form";
import { PlayerSignupUnavailable } from "@/components/player-signup-gate";
import { playerSignupStatus } from "@/lib/signup-access";
import { parents } from "@/db/schema";
import { getDb } from "@/db";
import { FunnelBeacon } from "@/components/funnel-beacon";
import { emptyDraft, upcomingWeekends, WEEKENDS_SHOWN, type PlayerDraft } from "@/lib/player-rules";
import { draftResumeToken, loadSignupDraft } from "@/lib/draft-store";
import type { ParentDraftPayload } from "@/lib/signup-draft";
import { listSports, preferredSport } from "@/lib/sport";
import { claimParent, ensureParentProfile } from "@/lib/accounts";
import { getRequestViewer, usesParentArea } from "@/lib/viewer";
import { LISTED_BY_NUMBER } from "@/lib/safety-copy";
import { PICKUP_EVENT, pickupListingFromSearch } from "@/lib/cooperstown-pickup";

export const metadata: Metadata = {
  title: "Add a player",
  robots: { index: false, follow: false },
};

export default function NewPlayerPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string; notice?: string; pickup?: string }>;
}) {
  return (
    <Suspense fallback={<main className="parent-panel">Loading…</main>}>
      <NewPlayer searchParams={searchParams} />
    </Suspense>
  );
}

function withSavedDraft(sport: string, saved: ParentDraftPayload): PlayerDraft {
  const base = emptyDraft(sport);
  return {
    ...base,
    sport: saved.sport || base.sport,
    birthYear: saved.birthYear,
    ageGroup: saved.ageGroup,
    positions: saved.positions,
    skillLevels: saved.skillLevels,
    state: saved.state,
    county: saved.county,
    pickupEvent: saved.pickupEvent,
    status: saved.status,
    travelMiles: saved.travelMiles,
    note: saved.note,
    stats: saved.stats.map((stat) => ({ ...stat, lockedName: false })),
    highlights: saved.highlights,
    availability: saved.availability as PlayerDraft["availability"],
  };
}

async function NewPlayer({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string; notice?: string; pickup?: string }>;
}) {
  await connection();
  const query = await searchParams;
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const signupStatus = await playerSignupStatus();
  if (signupStatus !== "open" && viewer.role !== "admin") return <PlayerSignupUnavailable status={signupStatus} />;
  if (!usesParentArea(viewer)) {
    if (viewer.role === null && viewer.signupIntent === "parent") {
      const claimed = await claimParent(viewer);
      if (!claimed.ok) {
        return (
          <main className="parent-panel">
            <h1>Add a player</h1>
            <p className="field-error">{claimed.error}</p>
          </main>
        );
      }
    } else {
      redirect("/parent");
    }
  }
  if (viewer.role === "admin") {
    const ready = await ensureParentProfile(viewer.userId);
    if (!ready.ok) redirect("/parent");
  }
  const sports = await listSports();
  const sport = preferredSport(sports);
  const db = getDb();
  const [parent] = db
    ? await db
        .select({ termsAcceptedAt: parents.termsAcceptedAt, heardAbout: parents.heardAbout })
        .from(parents)
        .where(eq(parents.userId, viewer.userId))
        .limit(1)
    : [];
  if (!sport) {
    return (
      <main className="parent-panel">
        <h1>Add a player</h1>
        <p>The sport list is not available yet. Run the database migration, then try again.</p>
      </main>
    );
  }
  const savedDraft = await loadSignupDraft({
    audience: "parent",
    token: await draftResumeToken(query.draft),
    userId: viewer.userId,
  });
  const draft = savedDraft?.parent ? withSavedDraft(sport.slug, savedDraft.parent) : emptyDraft(sport.slug);
  if (pickupListingFromSearch(query) && !draft.pickupEvent) draft.pickupEvent = PICKUP_EVENT;
  const notice =
    query.notice === "emailed"
      ? "We saved this draft and emailed you a private link to it."
      : query.notice === "saved"
        ? "We saved this draft. The resume email sends when email delivery is configured."
        : query.notice === "error"
          ? "Could not save this draft."
          : query.notice === "guardian"
            ? "Confirm you are 18 or older and this player's parent or legal guardian before saving any player details, including a draft."
            : null;
  return (
    <main className="parent-panel">
      <FunnelBeacon audience="parent" event="dropoff" step="listing" />
      <p className="meta">
        <Link href="/parent">Back to your players</Link>
      </p>
      <h1>Add a player</h1>
      <p className="step-banner">Step 2 of 2 · Free · No card</p>
      {notice ? <p className="meta">{notice}</p> : null}
      <p className="lead">
        Coaches see a number, state, and county. This form does not ask for a name, town, address,
        email, or phone. {LISTED_BY_NUMBER} Confirm you are an adult parent or legal guardian before
        saving any player details, including a draft.
      </p>
      <PlayerForm
        sports={sports}
        weekends={upcomingWeekends(WEEKENDS_SHOWN, new Date())}
        draft={draft}
        needsAgreement={!parent?.termsAcceptedAt}
        askHeardAbout={!parent?.heardAbout}
      />
    </main>
  );
}
