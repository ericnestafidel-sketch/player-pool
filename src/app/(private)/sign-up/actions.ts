"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { parents, players } from "@/db/schema";
import { getDb } from "@/db";
import { claimParent, ensureParentProfile } from "@/lib/accounts";
import { persistPlayerAffiliate } from "@/lib/affiliate-store";
import { persistPlayerUtm, readUtmCookie } from "@/lib/utm-store";
import { attributionFromUtmTouch, chooseSignupAttribution, utmTouchFromDraftAttribution } from "@/lib/utm";
import { countNearbyMatchingNeeds } from "@/lib/board";
import { livePickupSpotsLeft } from "@/lib/cooperstown-pickup-store";
import { PICKUP_EVENT } from "@/lib/cooperstown-pickup";
import {
  completeSignupDraft,
  draftResumeToken,
  loadSignupDraft,
  saveSignupDraft,
  sendRequestedParentDraftResume,
} from "@/lib/draft-store";
import { consumeRateLimits, hashKeyPart } from "@/lib/rate-limit";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { LEGAL_VERSION } from "@/lib/legal";
import { notifyCoachesOfNewPlayer } from "@/lib/new-player-alert";
import { notifyPickupCoachOfListing } from "@/lib/pickup-alert";
import {
  affiliateTouchFromDraft,
  draftFirstPayload,
  playerInputFromDraft,
  screen1FromPayload,
} from "@/lib/parent-signup-draft";
import {
  draftPositions,
  draftSkillLevels,
  mergeAttribution,
  parseParentDraftScreen1,
  screen1IsComplete,
  type ParentDraftScreen1,
} from "@/lib/parent-draft-screen1";
import { notifyParentOfMatchingOpenNeeds } from "@/lib/parent-need-alert";
import { sendParentWelcomeOnce } from "@/lib/parent-welcome";
import { countParentPlayers, saveParentPlayer } from "@/lib/player-store";
import { formatPlayerLabel } from "@/lib/safety";
import { playerSignupStatus, SIGNUP_FULL_MESSAGE } from "@/lib/signup-access";
import { DRAFT_RESUME_COOKIE, normalizeDraftEmail, parentDraftPayload, rescueOptInChecked } from "@/lib/signup-draft";
import { normalizeSignupSource } from "@/lib/signup-source";
import { freeSeasonSpotsRemaining } from "@/lib/stripe-billing";
import { getRequestViewer, usesParentArea } from "@/lib/viewer";

/** Kept so the old save-place form still typechecks. Live parent sign-up no longer uses it. */
export async function savePlace(formData: FormData): Promise<void> {
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const emailValue = formData.get("email");
  const saved = await saveSignupDraft({
    audience: "parent",
    userId: null,
    email: typeof emailValue === "string" ? emailValue : null,
    step: "account",
    payload: parentDraftPayload({}),
    rescueOptIn: rescueOptInChecked(formData),
    ip,
  });
  await recordFunnelEvent({ audience: "parent", event: "dropoff", step: "account" });
  const notice = saved.ok ? (saved.emailed ? "emailed" : "saved") : "error";
  redirect(`/sign-up?notice=${notice}`);
}

export type PreviewSignupState = {
  nearbyNeeds: number | null;
  pickupSpots: number | null;
  freeSpots: number;
};

export async function previewParentSignup(input: {
  ageGroup: string;
  state: string;
  county: string;
  primaryPosition: string;
  alsoPlays: string[];
  level: string;
  listing?: string;
}): Promise<PreviewSignupState> {
  const draft = parseParentDraftScreen1(input);
  const pickup = draft.listing === PICKUP_EVENT;
  const nearbyPromise =
    !pickup && screen1IsComplete({ ...draft, lookingFor: draft.lookingFor || "roster" })
      ? countNearbyMatchingNeeds({
          ageGroup: draft.ageGroup,
          positions: draftPositions(draft),
          skillLevels: draftSkillLevels(draft),
          state: draft.state,
          county: draft.county,
        }).catch(() => null)
      : Promise.resolve(null);
  const pickupPromise = pickup ? livePickupSpotsLeft().catch(() => null) : Promise.resolve(null);
  const [nearbyNeeds, pickupSpots, freeSpots] = await Promise.all([
    nearbyPromise,
    pickupPromise,
    freeSeasonSpotsRemaining(),
  ]);
  return { nearbyNeeds, pickupSpots, freeSpots };
}

export async function saveParentSignupEmailDraft(input: {
  draft: ParentDraftScreen1;
  email: string;
  rescueOptIn: boolean;
}): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const draft = parseParentDraftScreen1({ ...input.draft, email: input.email });
  if (!screen1IsComplete(draft) || !draft.guardianAgreed) {
    return { ok: false, error: "Confirm you are 18 or older and this player's parent or guardian before saving player details." };
  }
  const email = normalizeDraftEmail(input.email);
  if (!email) return { ok: false, error: "Enter a valid email address." };
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const cookieTouch = await readUtmCookie();
  const draftTouch = utmTouchFromDraftAttribution(draft.attribution);
  const touch = chooseSignupAttribution(cookieTouch, draftTouch);
  const attributed = {
    ...draft,
    guardianAgreed: true,
    rescueOptIn: input.rescueOptIn,
    email,
    attribution: { ...draft.attribution, ...attributionFromUtmTouch(touch) },
  };
  const saved = await saveSignupDraft({
    audience: "parent",
    userId: null,
    email,
    step: "account",
    payload: draftFirstPayload(attributed),
    rescueOptIn: input.rescueOptIn,
    ip,
    sendResumeEmail: false,
  });
  if (!saved.ok) return saved;
  const jar = await cookies();
  jar.set(DRAFT_RESUME_COOKIE, saved.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  await recordFunnelEvent({ audience: "parent", event: "account_start", step: "account" });
  return { ok: true, token: saved.token };
}

const FINISH_LATER_HOUR_MS = 60 * 60 * 1000;

export async function requestParentDraftFinishLaterLink(input: {
  draft: ParentDraftScreen1;
  email: string;
}): Promise<{ ok: true; token: string; emailed: boolean; alreadySent: boolean } | { ok: false; error: string }> {
  const draft = parseParentDraftScreen1({ ...input.draft, email: input.email });
  if (!screen1IsComplete(draft) || !draft.guardianAgreed) {
    return { ok: false, error: "Confirm you are 18 or older and this player's parent or guardian before saving player details." };
  }
  const email = normalizeDraftEmail(input.email);
  if (!email) return { ok: false, error: "Enter a valid email address." };
  if (!getDb()) return { ok: false, error: "Database is not configured yet." };
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const allowed = await consumeRateLimits([
    { key: `finish-later:ip:${hashKeyPart(ip ?? "unknown")}`, limit: 5, windowMs: FINISH_LATER_HOUR_MS },
    { key: "finish-later:global:hour", limit: 30, windowMs: FINISH_LATER_HOUR_MS },
    { key: `finish-later:email:${hashKeyPart(email)}`, limit: 3, windowMs: FINISH_LATER_HOUR_MS },
  ]);
  if (!allowed) return { ok: false, error: "Too many saved sign-ups from this network. Try again later." };
  const cookieTouch = await readUtmCookie();
  const draftTouch = utmTouchFromDraftAttribution(draft.attribution);
  const touch = chooseSignupAttribution(cookieTouch, draftTouch);
  const attributed = {
    ...draft,
    guardianAgreed: true,
    email,
    attribution: { ...draft.attribution, ...attributionFromUtmTouch(touch) },
  };
  const saved = await saveSignupDraft({
    audience: "parent",
    userId: null,
    email,
    step: "preview",
    payload: draftFirstPayload(attributed),
    rescueOptIn: false,
    ip,
    sendResumeEmail: false,
  });
  if (!saved.ok) return saved;
  const jar = await cookies();
  jar.set(DRAFT_RESUME_COOKIE, saved.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  const resume = await sendRequestedParentDraftResume(saved.token);
  if (!resume.ok) return resume;
  await recordFunnelEvent({ audience: "parent", event: "finish_later_requested", step: "preview" });
  return { ok: true, token: saved.token, emailed: resume.sent, alreadySent: resume.alreadySent };
}

export async function loadParentSignupDraft(token?: string): Promise<ParentDraftScreen1 | null> {
  const resume = await draftResumeToken(token);
  const viewer = await getRequestViewer();
  const loaded = await loadSignupDraft({
    audience: "parent",
    token: resume,
    userId: viewer?.userId ?? null,
  });
  if (!loaded?.parent) return null;
  return {
    ...screen1FromPayload(loaded.parent),
    email: loaded.email ?? "",
    draftToken: loaded.token,
    step: 3,
  };
}

export type PublishSignupState =
  | { ok: true; playerId: string; label: string; ageGroup: string }
  | { ok: false; error: string };

export async function publishParentSignup(input: {
  draft: ParentDraftScreen1;
  token?: string;
}): Promise<PublishSignupState> {
  const viewer = await getRequestViewer();
  if (!viewer) return { ok: false, error: "Verify your email to save this listing." };
  if (!viewer.emailVerified) return { ok: false, error: "Verify your email to save this listing." };
  if (viewer.role === "coach" || viewer.signupIntent === "coach") {
    return { ok: false, error: "Coach accounts cannot list a player." };
  }
  if (viewer.role !== "admin") {
    const signupStatus = await playerSignupStatus();
    if (signupStatus === "full") return { ok: false, error: SIGNUP_FULL_MESSAGE };
    if (signupStatus !== "open") return { ok: false, error: "Player sign-up is coming soon." };
  }
  if (viewer.role === null) {
    const claimed = await claimParent({ ...viewer, signupIntent: "parent" });
    if (!claimed.ok) return claimed;
  }
  if (viewer.role === "admin") {
    const ready = await ensureParentProfile(viewer.userId);
    if (!ready.ok) return { ok: false, error: ready.error };
  } else if (!usesParentArea(viewer) && viewer.role !== null) {
    return { ok: false, error: "Only a parent can list a player." };
  }

  const posted = parseParentDraftScreen1({ ...input.draft, guardianAgreed: input.draft.guardianAgreed });
  const resume = await draftResumeToken(input.token || posted.draftToken);
  const saved = await loadSignupDraft({
    audience: "parent",
    token: resume,
    userId: viewer.userId,
  });
  const restored = saved?.parent ? screen1FromPayload(saved.parent) : null;
  const draft = screen1IsComplete(posted)
    ? {
        ...posted,
        guardianAgreed: posted.guardianAgreed || saved?.parent?.guardianAgreed === true,
        reviewAgreed: posted.reviewAgreed || saved?.parent?.reviewAgreed === true,
        attribution: mergeAttribution(restored?.attribution ?? {}, posted.attribution),
      }
    : restored
      ? restored
      : posted;
  if (!draft.guardianAgreed) {
    return { ok: false, error: "Confirm you are 18 or older and this player's parent or guardian." };
  }
  if (!draft.reviewAgreed) {
    return { ok: false, error: "Review the details and any highlight video, then agree before the profile shows." };
  }
  const playerInput = playerInputFromDraft({ ...draft, guardianAgreed: true, reviewAgreed: true });
  if (!playerInput) return { ok: false, error: "Finish the player card before saving this listing." };

  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };

  const existingCount = await countParentPlayers(viewer.userId);
  if (existingCount > 0) {
    const [existing] = await db
      .select({ id: players.id, publicNumber: players.publicNumber, ageGroup: players.ageGroup })
      .from(players)
      .where(and(eq(players.parentId, viewer.userId), isNull(players.deletedAt)))
      .orderBy(desc(players.createdAt))
      .limit(1);
    if (existing) {
      await completeSignupDraft(viewer.userId, "parent");
      return {
        ok: true,
        playerId: existing.id,
        label: formatPlayerLabel(existing.publicNumber),
        ageGroup: existing.ageGroup,
      };
    }
  }

  const [parent] = await db
    .select({ termsAcceptedAt: parents.termsAcceptedAt, signupSource: parents.signupSource })
    .from(parents)
    .where(eq(parents.userId, viewer.userId))
    .limit(1);
  if (!parent?.termsAcceptedAt) {
    await db
      .update(parents)
      .set({ termsAcceptedAt: new Date(), termsVersion: LEGAL_VERSION })
      .where(eq(parents.userId, viewer.userId));
  }
  const source = normalizeSignupSource(draft.attribution.ref);
  if (source && !parent?.signupSource) {
    await db.update(parents).set({ signupSource: source }).where(eq(parents.userId, viewer.userId));
  }

  const created = await saveParentPlayer(viewer.userId, playerInput);
  if (!created.ok) return created;
  const [row] = await db
    .select({ publicNumber: players.publicNumber, ageGroup: players.ageGroup })
    .from(players)
    .where(eq(players.id, created.id))
    .limit(1);
  if (!row) return { ok: false, error: "Could not save the profile." };

  await persistPlayerAffiliate({
    playerId: created.id,
    parentId: viewer.userId,
    state: playerInput.state,
    ageGroup: playerInput.ageGroup,
    birthYear: playerInput.birthYear,
    county: playerInput.county,
    adminTest: viewer.role === "admin",
    createdAt: new Date(),
    fallbackTouch: affiliateTouchFromDraft(draft),
  });
  await persistPlayerUtm({
    playerId: created.id,
    fallback: utmTouchFromDraftAttribution(draft.attribution),
  });
  await recordFunnelEvent({
    audience: "parent",
    event: "listing_visible",
    userId: viewer.userId,
    isTest: viewer.role === "admin",
  });
  await recordFunnelEvent({
    audience: "parent",
    event: "listing_published",
    userId: viewer.userId,
    isTest: viewer.role === "admin",
  });
  await completeSignupDraft(viewer.userId, "parent");
  const jar = await cookies();
  jar.delete(DRAFT_RESUME_COOKIE);

  const newPlayerId = created.id;
  after(async () => {
    await notifyCoachesOfNewPlayer(newPlayerId);
    await notifyPickupCoachOfListing(newPlayerId);
    await notifyParentOfMatchingOpenNeeds(newPlayerId);
    await sendParentWelcomeOnce(viewer.userId);
  });

  return {
    ok: true,
    playerId: created.id,
    label: formatPlayerLabel(row.publicNumber),
    ageGroup: row.ageGroup,
  };
}
