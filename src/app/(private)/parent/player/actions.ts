"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { parents, players } from "@/db/schema";
import { getDb } from "@/db";
import { LEGAL_VERSION } from "@/lib/legal";
import { notifyCoachesOfNewPlayer } from "@/lib/new-player-alert";
import { notifyPickupCoachOfListing } from "@/lib/pickup-alert";
import { notifyParentOfMatchingOpenNeeds } from "@/lib/parent-need-alert";
import { sendParentWelcomeOnce } from "@/lib/parent-welcome";
import { draftFromFormData, parsePlayerForm, type PlayerDraft } from "@/lib/player-rules";
import { saveParentPlayer, setPlayerPaused, softDeletePlayer } from "@/lib/player-store";
import { listSports } from "@/lib/sport";
import { playerSignupStatus, SIGNUP_FULL_MESSAGE } from "@/lib/signup-access";
import { isPlayerId } from "@/lib/player-access";
import { requireParentActor } from "@/lib/parent-actor";
import { getRequestViewer } from "@/lib/viewer";
import { normalizeHeardAbout } from "@/lib/signup-source";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";
import { persistPlayerAffiliate } from "@/lib/affiliate-store";
import { fallbackUtmTouch, persistPlayerUtm } from "@/lib/utm-store";
import { completeSignupDraft, saveSignupDraft } from "@/lib/draft-store";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { parentDraftFromForm, rescueOptInChecked } from "@/lib/signup-draft";

export type PlayerFormState = {
  ok?: boolean;
  error?: string;
  fieldErrors: Record<string, string>;
  draft?: PlayerDraft;
  guardianAgreed?: boolean;
  revision?: number;
};

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function refreshPlayer(playerId: string) {
  revalidatePath("/parent");
  revalidatePath("/coach/search");
  revalidatePath(`/parent/player/${playerId}`);
  revalidatePath(`/players/${playerId}`);
}

async function parentId(): Promise<string> {
  return requireParentActor();
}

function submittedState(
  formData: FormData,
  sports: Awaited<ReturnType<typeof listSports>>,
  existingId: string,
  fieldErrors: Record<string, string>,
  error: string,
): PlayerFormState {
  return {
    error,
    fieldErrors,
    draft: draftFromFormData(formData, sports, existingId),
    guardianAgreed: formData.get("guardian") === "on",
    revision: Date.now(),
  };
}

export async function savePlayer(
  _previous: PlayerFormState,
  formData: FormData,
): Promise<PlayerFormState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const existingId = text(formData.get("playerId"));
  const sports = await listSports();
  if (!existingId && viewer.role !== "admin") {
    const signupStatus = await playerSignupStatus();
    if (signupStatus !== "open") {
      if (signupStatus === "full") {
        return submittedState(formData, sports, existingId, {}, SIGNUP_FULL_MESSAGE);
      }
      redirect("/parent/player/new");
    }
  }
  const id = await parentId();
  // Editing: the age already saved on this parent's listing stays allowed, even if it is 18U.
  let savedAgeGroup: string | null = null;
  let allowMissingBirthYear = false;
  if (existingId && isPlayerId(existingId)) {
    const db = getDb();
    if (db) {
      const [row] = await db
        .select({ ageGroup: players.ageGroup, birthYear: players.birthYear })
        .from(players)
        .where(and(eq(players.id, existingId), eq(players.parentId, id), isNull(players.deletedAt)))
        .limit(1);
      savedAgeGroup = row?.ageGroup ?? null;
      allowMissingBirthYear = row?.birthYear == null;
    }
  }
  const parsed = parsePlayerForm(formData, sports, new Date(), { savedAgeGroup, allowMissingBirthYear });
  if (!parsed.ok) {
    return submittedState(formData, sports, existingId, parsed.fieldErrors, parsed.error);
  }
  if (formData.get("guardian") !== "on") {
    const message =
      "Confirm you are 18 or older and this player's parent or guardian, and agree to the Terms and Privacy Policy.";
    return submittedState(formData, sports, existingId, { guardian: message }, message);
  }
  if (formData.get("reviewAgreed") !== "on") {
    const message = "Review the details and any highlight video, then agree before the profile shows.";
    return submittedState(formData, sports, existingId, { review: message }, message);
  }
  if (!existingId) {
    const agreement = await recordFirstPlayerAgreement(id, true);
    if (agreement) {
      return submittedState(formData, sports, existingId, { guardian: agreement }, agreement);
    }
  }
  if (!existingId) {
    // Optional "How did you hear about us?" Only fills an empty answer.
    const heardAbout = normalizeHeardAbout(formData.get("heardAbout"));
    const db = getDb();
    if (heardAbout && db) {
      try {
        await db
          .update(parents)
          .set({ heardAbout })
          .where(and(eq(parents.userId, id), isNull(parents.heardAbout)));
      } catch (error) {
        console.error("Could not save how-heard answer", error instanceof Error ? error.name : "");
      }
    }
  }
  const result = await saveParentPlayer(id, parsed.value, existingId || undefined);
  if (!result.ok)
    return submittedState(
      formData,
      sports,
      existingId,
      result.error.startsWith("The note") ? { note: result.error } : {},
      result.error,
    );
  refreshPlayer(result.id);
  if (!existingId) {
    // Email nearby coaches, and email this parent about open Needs this player matches, after the
    // response. Only a newly added profile. Neither call throws, so neither one fails the save.
    const newPlayerId = result.id;
    after(async () => {
      await notifyCoachesOfNewPlayer(newPlayerId);
      await notifyPickupCoachOfListing(newPlayerId);
      await notifyParentOfMatchingOpenNeeds(newPlayerId);
    });
    // One-time parent welcome, after the response. It sends only if this parent has a real player and
    // has not had it yet. It never throws and never fails the save.
    const welcomeParentId = id;
    after(async () => {
      await sendParentWelcomeOnce(welcomeParentId);
    });
  }
  if (!existingId) {
    await persistPlayerAffiliate({
      playerId: result.id,
      parentId: id,
      state: parsed.value.state,
      ageGroup: parsed.value.ageGroup,
      birthYear: parsed.value.birthYear,
      county: parsed.value.county,
      adminTest: viewer.role === "admin",
      createdAt: new Date(),
    });
    const utmField = formData.get("pp_utm");
    await persistPlayerUtm({
      playerId: result.id,
      fallback: fallbackUtmTouch({ formValue: typeof utmField === "string" ? utmField : null }),
    });
    await recordFunnelEvent({
      audience: "parent",
      event: "listing_visible",
      userId: id,
      isTest: viewer.role === "admin",
    });
    await completeSignupDraft(id, "parent");
    redirect(`/parent/player/${result.id}?created=1`);
  }
  return { ok: true, fieldErrors: {} };
}

async function recordFirstPlayerAgreement(parentId: string, agreed: boolean): Promise<string | null> {
  const db = getDb();
  if (!db) return "Database is not configured yet.";
  const [parent] = await db
    .select({ termsAcceptedAt: parents.termsAcceptedAt })
    .from(parents)
    .where(eq(parents.userId, parentId))
    .limit(1);
  if (parent?.termsAcceptedAt) return null;
  if (!agreed) {
    return "Confirm you are 18 or older and this player's parent or guardian, and agree to the Terms and Privacy Policy.";
  }
  await db
    .update(parents)
    .set({ termsAcceptedAt: new Date(), termsVersion: LEGAL_VERSION })
    .where(eq(parents.userId, parentId));
  return null;
}

export async function saveListingDraft(formData: FormData): Promise<void> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (formData.get("guardian") !== "on") {
    redirect("/parent/player/new?notice=guardian");
  }
  const payload = parentDraftFromForm(formData);
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const saved = await saveSignupDraft({
    audience: "parent",
    userId: viewer.userId,
    email: null,
    step: "listing",
    payload,
    rescueOptIn: rescueOptInChecked(formData),
    ip,
  });
  await recordFunnelEvent({ audience: "parent", event: "dropoff", step: "listing", userId: viewer.userId });
  const notice = saved.ok ? (saved.emailed ? "emailed" : "saved") : "error";
  redirect(`/parent/player/new?draft=${saved.ok ? saved.token : ""}&notice=${notice}`);
}

export async function pausePlayer(formData: FormData) {
  const id = await parentId();
  const playerId = text(formData.get("playerId"));
  const paused = formData.get("paused") === "true";
  const result = await setPlayerPaused(id, playerId, paused);
  if (!result.ok) redirect("/parent");
  refreshPlayer(playerId);
}

export async function deletePlayer(formData: FormData) {
  const id = await parentId();
  const playerId = text(formData.get("playerId"));
  await softDeletePlayer(id, playerId);
  revalidatePath("/parent");
  revalidatePath("/coach/search");
  revalidatePath(`/players/${playerId}`);
  redirect("/parent");
}
