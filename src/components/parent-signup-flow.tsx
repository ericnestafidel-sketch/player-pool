"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FunnelBeacon } from "@/components/funnel-beacon";
import { ParentDraftScreen1Form } from "@/components/parent-draft-screen1";
import { ParentSignupFinishLater } from "@/components/parent-signup-finish-later";
import { ParentSignupScreen2 } from "@/components/parent-signup-screen2";
import { ParentSignupScreen3 } from "@/components/parent-signup-screen3";
import { previewParentSignup, publishParentSignup } from "@/app/(private)/sign-up/actions";
import { markFunnelStep } from "@/lib/funnel-actions";
import { postFunnelBeacon } from "@/lib/funnel-beacon-client";
import { readStoredUtmJson } from "@/components/utm-capture";
import {
  attributionFromSearch,
  clearParentDraftScreen1,
  emptyParentDraftScreen1,
  listingFromSearch,
  mergeAttribution,
  readParentDraftScreen1,
  screen1IsComplete,
  verifiedFreeSpots,
  withPickupSignupDefaults,
  writeParentDraftScreen1,
  type DraftAttribution,
  type ParentDraftScreen1,
} from "@/lib/parent-draft-screen1";
import { attributionFromUtmTouch, parseUtmTouch } from "@/lib/utm";
import { PICKUP_EVENT, PICKUP_FUNNEL_STEP, normalizePickupListing } from "@/lib/cooperstown-pickup";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function emptySubscribe() {
  return () => {};
}

function restoredDraft(
  initialAttribution: DraftAttribution,
  serverDraft: ParentDraftScreen1 | null,
  initialListing: ParentDraftScreen1["listing"] = "",
): ParentDraftScreen1 {
  const stored = readParentDraftScreen1(browserStorage());
  const fromUrl = attributionFromSearch(window.location.search);
  const listingFromUrl = listingFromSearch(window.location.search) || initialListing;
  const fromStore = attributionFromUtmTouch(parseUtmTouch(readStoredUtmJson()));
  const base = screen1IsComplete(stored) || stored.ageGroup ? stored : (serverDraft ?? stored);
  const next = withPickupSignupDefaults({
    ...base,
    listing: normalizePickupListing(listingFromUrl || base.listing || serverDraft?.listing || ""),
    attribution: mergeAttribution(
      mergeAttribution(mergeAttribution(base.attribution, fromStore), initialAttribution),
      fromUrl,
    ),
    email: base.email || serverDraft?.email || "",
    draftToken: base.draftToken || serverDraft?.draftToken || "",
    guardianAgreed: base.guardianAgreed || serverDraft?.guardianAgreed === true,
    reviewAgreed: base.reviewAgreed || serverDraft?.reviewAgreed === true,
    step: 1,
  });
  next.step = screen1IsComplete(next) ? base.step : 1;
  if (next.step === 3 && !next.reviewAgreed) next.step = 2;
  if (!next.guardianAgreed) return next;
  return writeParentDraftScreen1(browserStorage(), next);
}

export function ParentSignupFlow({
  openNeeds,
  initialFreeSpots = null,
  initialAttribution = {},
  initialListing = "",
  clerkReady,
  signedIn,
  serverDraft = null,
  termsSource = "",
}: {
  openNeeds: number;
  initialFreeSpots?: number | null;
  initialAttribution?: DraftAttribution;
  initialListing?: ParentDraftScreen1["listing"];
  clerkReady: boolean;
  signedIn: boolean;
  serverDraft?: ParentDraftScreen1 | null;
  termsSource?: string;
}) {
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  if (!hydrated) {
    return (
      <ParentDraftScreen1Form
        openNeeds={openNeeds}
        freeSpots={initialFreeSpots}
        live
        initialAttribution={initialAttribution}
        draft={withPickupSignupDefaults({
          ...emptyParentDraftScreen1(),
          listing: initialListing,
          attribution: initialAttribution,
        })}
        onDraftChange={() => {}}
      />
    );
  }
  return (
    <HydratedFlow
      openNeeds={openNeeds}
      initialFreeSpots={initialFreeSpots}
      initialAttribution={initialAttribution}
      initialListing={initialListing}
      clerkReady={clerkReady}
      signedIn={signedIn}
      serverDraft={serverDraft}
      termsSource={termsSource}
    />
  );
}

function HydratedFlow({
  openNeeds,
  initialFreeSpots,
  initialAttribution,
  initialListing,
  clerkReady,
  signedIn,
  serverDraft,
  termsSource,
}: {
  openNeeds: number;
  initialFreeSpots: number | null;
  initialAttribution: DraftAttribution;
  initialListing: ParentDraftScreen1["listing"];
  clerkReady: boolean;
  signedIn: boolean;
  serverDraft: ParentDraftScreen1 | null;
  termsSource: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => restoredDraft(initialAttribution, serverDraft, initialListing));
  const [nearbyNeeds, setNearbyNeeds] = useState<number | null>(null);
  const [pickupSpots, setPickupSpots] = useState<number | null>(null);
  const [freeSpots, setFreeSpots] = useState<number | null>(() => verifiedFreeSpots(initialFreeSpots));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!draft.guardianAgreed) return;
    writeParentDraftScreen1(browserStorage(), draft);
  }, [draft]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [draft.step]);

  const previewAgeGroup = draft.ageGroup;
  const previewState = draft.state;
  const previewCounty = draft.county;
  const previewPrimaryPosition = draft.primaryPosition;
  const previewAlsoPlays = draft.alsoPlays;
  const previewLevel = draft.level;
  const previewLookingFor = draft.lookingFor;
  const previewListing = draft.listing;
  const previewStep = draft.step;
  const previewReady = screen1IsComplete({
    ...emptyParentDraftScreen1(),
    listing: draft.listing,
    ageGroup: previewAgeGroup,
    state: previewState,
    county: previewCounty,
    primaryPosition: previewPrimaryPosition,
    alsoPlays: previewAlsoPlays,
    lookingFor: previewLookingFor,
    level: previewLevel,
  });

  useEffect(() => {
    if ((previewStep !== 2 && previewStep !== 3) || !previewReady) return;
    let cancelled = false;
    void markFunnelStep("parent", "preview_view", "preview");
    void previewParentSignup({
      ageGroup: previewAgeGroup,
      state: previewState,
      county: previewCounty,
      primaryPosition: previewPrimaryPosition,
      alsoPlays: previewAlsoPlays,
      level: previewLevel,
      listing: previewListing,
    })
      .then((preview) => {
        if (cancelled) return;
        setNearbyNeeds(preview.nearbyNeeds);
        setPickupSpots(preview.pickupSpots);
        const nextSpots = verifiedFreeSpots(preview.freeSpots);
        if (nextSpots != null) setFreeSpots(nextSpots);
      })
      .catch(() => {
        if (cancelled) return;
        setNearbyNeeds(null);
        setPickupSpots(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    previewStep,
    previewReady,
    previewAgeGroup,
    previewState,
    previewCounty,
    previewPrimaryPosition,
    previewAlsoPlays,
    previewLevel,
    previewListing,
  ]);

  function update(next: ParentDraftScreen1 | ((current: ParentDraftScreen1) => ParentDraftScreen1)) {
    setDraft((current) => (typeof next === "function" ? next(current) : next));
  }

  async function publish(token?: string) {
    setBusy(true);
    setError(null);
    const result = await publishParentSignup({ draft, token: token || draft.draftToken });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    clearParentDraftScreen1(browserStorage());
    router.push(`/sign-up/listed?player=${encodeURIComponent(result.playerId)}`);
  }

  return (
    <>
      {draft.step === 1 ? (
        <>
          <FunnelBeacon
            audience="parent"
            event="start"
            step={draft.listing === PICKUP_EVENT ? PICKUP_FUNNEL_STEP : ""}
          />
          <FunnelBeacon audience="parent" event="draft_start" />
          <ParentDraftScreen1Form
            openNeeds={openNeeds}
            freeSpots={freeSpots}
            live
            draft={draft}
            onDraftChange={update}
            onContinue={(next) => {
              postFunnelBeacon("parent", "screen1_complete", "screen1");
              void markFunnelStep("parent", "screen1_complete", "screen1");
              update({ ...next, step: 2, reviewAgreed: false });
            }}
          />
        </>
      ) : null}
      {draft.step === 2 || draft.step === 3 ? (
        <ParentSignupScreen2
          draft={draft}
          nearbyNeeds={nearbyNeeds}
          pickupSpots={pickupSpots}
          freeSpots={freeSpots}
          error={error}
          busy={busy}
          showPublish={draft.step === 2}
          finishLater={
            draft.step === 2 ? (
              <ParentSignupFinishLater draft={draft} onSaved={(patch) => update({ ...draft, ...patch })} />
            ) : null
          }
          emailStep={
            draft.step === 3 ? (
              <ParentSignupScreen3
                draft={draft}
                clerkReady={clerkReady}
                embedded
                onDraftChange={(patch) => update({ ...draft, ...patch })}
                onVerified={(token) => publish(token)}
                onBack={() => update({ ...draft, step: 2 })}
              />
            ) : null
          }
          termsSource={termsSource}
          onDraftChange={(patch) => update({ ...draft, ...patch })}
          onEdit={() => update({ ...draft, step: 1 })}
          onGuardian={(agreed) => update({ ...draft, guardianAgreed: agreed, reviewAgreed: agreed ? draft.reviewAgreed : false })}
          onReview={(agreed) => update({ ...draft, reviewAgreed: agreed })}
          onContinue={() => {
            if (!draft.guardianAgreed) {
              setError("Confirm you are 18 or older and this player's parent or guardian.");
              return;
            }
            if (!draft.reviewAgreed) {
              setError("Review the details and any highlight video, then agree before the profile shows.");
              return;
            }
            if (signedIn) {
              void publish();
              return;
            }
            update({ ...draft, step: 3 });
          }}
        />
      ) : null}
    </>
  );
}
