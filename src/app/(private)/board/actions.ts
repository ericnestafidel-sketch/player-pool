"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { closeBoardPost, reportBoardPost, saveBoardPost, type BoardInput } from "@/lib/board";
import { parseFillIn } from "@/lib/board-rules";
import { extendBoardPost } from "@/lib/need-lifecycle";
import type { BoardFormState } from "@/components/board-form";
import { noteReferralApplication } from "@/lib/referral";
import { startParentContact } from "@/lib/threads";
import { getRequestViewer } from "@/lib/viewer";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function inputFrom(formData: FormData): BoardInput {
  return {
    teamName: text(formData.get("teamName")),
    ageGroup: text(formData.get("ageGroup")),
    positions: formData.getAll("positions").filter((value): value is string => typeof value === "string"),
    skillLevels: formData.getAll("skillLevels").filter((value): value is string => typeof value === "string"),
    state: text(formData.get("state")),
    county: text(formData.get("county")),
    eventName: text(formData.get("eventName")),
    startsOn: text(formData.get("startsOn")),
    endsOn: text(formData.get("endsOn")),
    closesOn: text(formData.get("closesOn")),
    playersNeeded: text(formData.get("playersNeeded")),
    notes: text(formData.get("notes")),
    neededBy: text(formData.get("neededBy")),
    fillIn: parseFillIn(formData.get("fillIn")),
    pickupEvent: text(formData.get("pickupEvent")),
    spotsFilled: text(formData.get("spotsFilled")),
  };
}

export async function createBoardPost(_previous: BoardFormState, formData: FormData): Promise<BoardFormState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const values = inputFrom(formData);
  const result = await saveBoardPost(viewer, values);
  if (!result.ok) return { fieldErrors: result.fieldErrors, error: result.error, values, revision: Date.now() };
  revalidatePath("/board");
  revalidatePath("/");
  redirect(`/board/${result.id}?posted=1`);
}

export async function updateBoardPost(_previous: BoardFormState, formData: FormData): Promise<BoardFormState> {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const id = text(formData.get("postId"));
  const values = inputFrom(formData);
  const result = await saveBoardPost(viewer, values, id);
  if (!result.ok) return { fieldErrors: result.fieldErrors, error: result.error, values, revision: Date.now() };
  revalidatePath("/board");
  revalidatePath("/");
  revalidatePath(`/board/${id}`);
  redirect(`/board/${id}`);
}

export async function extendPost(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const id = text(formData.get("postId"));
  const result = await extendBoardPost(viewer, id);
  revalidatePath("/board");
  revalidatePath("/");
  revalidatePath(`/board/${id}`);
  if (!result.ok) redirect(`/board/${id}?extend=denied`);
  redirect(`/board/${id}?extended=${result.changed ? "1" : "0"}`);
}

export async function closePost(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const id = text(formData.get("postId"));
  await closeBoardPost(viewer, id);
  revalidatePath("/board");
  revalidatePath("/");
  revalidatePath(`/board/${id}`);
  redirect("/board");
}

export async function reportPost(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const id = text(formData.get("postId"));
  await reportBoardPost(viewer, id, text(formData.get("reason")));
  revalidatePath("/admin");
  redirect(`/board/${id}?reported=1`);
}

export async function messageCoach(formData: FormData) {
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.emailVerified) redirect(VERIFY_EMAIL_PATH);
  const note = text(formData.get("message"));
  const result = await startParentContact(
    viewer,
    text(formData.get("coachId")),
    text(formData.get("playerId")),
    note.length >= 8 ? note : "Applying with this player profile.",
  );
  const postId = text(formData.get("postId"));
  if (!result.ok) redirect(`/board/${postId}?error=1`);
  await noteReferralApplication(postId, viewer.userId);
  revalidatePath("/parent/inbox");
  revalidatePath("/coach/messages");
  redirect(`/parent/inbox/${result.requestId}`);
}
