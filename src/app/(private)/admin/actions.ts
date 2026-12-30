"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveCoachChecklist, saveInfoRequest, setCoachStatus, setFoundingCoach } from "@/lib/accounts";
import { saveApprovalLog } from "@/lib/coach-approval-log-store";
import { unknownText } from "@/lib/coach-approval-log";
import { moderateBoardPost } from "@/lib/board";
import { resolveReport, resolveThreadReport } from "@/lib/threads";
import { adminGate, adminPlayerDeleteIntent } from "@/lib/admin-players";
import { deletePlayerByAdmin } from "@/lib/account-removal";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import {
  coachWelcomeDiagnostics,
  resendCoachWelcome,
  sendPendingCoachWelcomes,
  type WelcomeOutcome,
} from "@/lib/coach-welcome";
import { parentWelcomeDiagnostics, sendPendingParentWelcomes } from "@/lib/parent-welcome";

async function requireAdminId(): Promise<string> {
  const viewer = await getRequestViewer();
  const needsClerk = Boolean(viewer?.emailVerified && viewer.role !== "admin");
  const clerkAdmin = needsClerk && viewer ? await clerkSaysAdmin(viewer.userId) : false;
  const gate = adminGate(
    viewer ? { role: viewer.role, emailVerified: viewer.emailVerified } : null,
    clerkAdmin,
  );
  if (!gate.ok) redirect(gate.redirectTo);
  if (!viewer) redirect("/sign-in");
  return viewer.userId;
}

function coachId(formData: FormData): string {
  const value = formData.get("coachId");
  return typeof value === "string" ? value.trim() : "";
}

export async function updateCoachStatus(formData: FormData) {
  const adminId = await requireAdminId();
  const status = formData.get("status");
  if (status !== "approved" && status !== "denied" && status !== "suspended") return;
  const reason = formData.get("reason");
  const result = await setCoachStatus({
    adminId,
    coachId: coachId(formData),
    status,
    reason: typeof reason === "string" ? reason.trim() : "",
  });
  revalidatePath("/admin");
  if (!result.ok && status === "approved") redirect("/admin?notice=approve-failed");
}

export async function saveCoachApprovalLog(formData: FormData) {
  const adminId = await requireAdminId();
  const id = coachId(formData);
  if (!id) return;
  const contacted = formData.get("referenceContacted");
  const recheck = formData.get("recheckDate");
  void adminId;
  await saveApprovalLog({
    coachId: id,
    checkedFacebook: formData.get("facebook") === "on",
    checkedOnline: formData.get("online") === "on",
    checkedTeamWebsite: formData.get("teamWebsite") === "on",
    checkedGoogle: formData.get("google") === "on",
    sourceLinks: unknownText(typeof formData.get("sourceLinks") === "string" ? String(formData.get("sourceLinks")) : ""),
    resultNotes: unknownText(typeof formData.get("resultNotes") === "string" ? String(formData.get("resultNotes")) : ""),
    referenceContacted: contacted === "yes" || contacted === "no" ? contacted : "unknown",
    referenceReply: unknownText(typeof formData.get("referenceReply") === "string" ? String(formData.get("referenceReply")) : ""),
    recheckDate: typeof recheck === "string" && /^\d{4}-\d{2}-\d{2}$/.test(recheck) ? recheck : null,
  });
  revalidatePath("/admin");
}

export async function toggleFoundingCoach(formData: FormData) {
  await requireAdminId();
  const enabled = formData.get("founding") === "true";
  const result = await setFoundingCoach(coachId(formData), enabled);
  revalidatePath("/admin");
  revalidatePath("/coach/profile");
  revalidatePath("/coach/search");
  revalidatePath("/parent/inbox");
  if (!result.ok) redirect("/admin?notice=founding-full");
}

export async function updateChecklist(formData: FormData) {
  await requireAdminId();
  await saveCoachChecklist({
    coachId: coachId(formData),
    teamPage: formData.get("teamPage") === "on",
    org: formData.get("org") === "on",
  });
  revalidatePath("/admin");
}

export async function reviewReport(formData: FormData) {
  const adminId = await requireAdminId();
  const decision = formData.get("decision");
  const reportId = formData.get("reportId");
  if ((decision !== "reinstate" && decision !== "keep") || typeof reportId !== "string") return;
  await resolveReport({ reportId: reportId.trim(), decision, adminId });
  revalidatePath("/admin");
  revalidatePath("/coach/search");
  revalidatePath("/coach/messages");
}

export async function reviewThreadReport(formData: FormData) {
  await requireAdminId();
  const decision = formData.get("decision");
  const reportId = formData.get("reportId");
  if ((decision !== "hide" && decision !== "suspend") || typeof reportId !== "string") return;
  await resolveThreadReport({ reportId: reportId.trim(), decision });
  revalidatePath("/admin");
  revalidatePath("/coach/search");
  revalidatePath("/coach/messages");
  revalidatePath("/parent/inbox");
}

export async function moderatePost(formData: FormData) {
  await requireAdminId();
  const action = formData.get("action");
  const postId = formData.get("postId");
  if ((action !== "hide" && action !== "remove") || typeof postId !== "string") return;
  await moderateBoardPost(postId.trim(), action);
  revalidatePath("/admin");
  revalidatePath("/board");
}

export async function askForInfo(formData: FormData) {
  await requireAdminId();
  const note = formData.get("note");
  await saveInfoRequest({
    coachId: coachId(formData),
    note: typeof note === "string" ? note : "",
  });
  revalidatePath("/admin");
}

function num(value: number): string {
  return String(Math.max(0, Math.floor(Number(value) || 0)));
}

/** Admin-only: run the welcome catch-up now and show the counts (no names or emails) on /admin. */
export async function sendWelcomeEmailsNow() {
  await requireAdminId();
  const result = await sendPendingCoachWelcomes();
  const diag = await coachWelcomeDiagnostics();
  revalidatePath("/admin");
  const query = new URLSearchParams({
    tab: "approved",
    welcome: "run",
    attempted: num(result.attempted),
    sent: num(result.sent),
    failed: num(result.failed),
    notConfigured: num(result.notConfigured),
    approved: num(diag.coachesByStatus["approved"] ?? 0),
    welcomed: num(diag.approvedWelcomed),
    notWelcomed: num(diag.approvedNotWelcomed),
    emailConfigured: diag.emailConfigured ? "yes" : "no",
    db: diag.dbConfigured ? "yes" : "no",
  });
  redirect("/admin?" + query.toString());
}

const RESEND_OUTCOMES: readonly WelcomeOutcome[] = ["sent", "not_configured", "failed", "no_email", "skipped", "no_db"];

/** Admin-only: clear one approved coach's welcome mark and send the welcome again. */
export async function resendWelcomeEmail(formData: FormData) {
  await requireAdminId();
  const outcome = await resendCoachWelcome(coachId(formData));
  revalidatePath("/admin");
  const safe = RESEND_OUTCOMES.includes(outcome) ? outcome : "failed";
  redirect("/admin?tab=approved&welcome=resend&outcome=" + safe);
}

/** Admin-only: run the parent welcome catch-up now and show the counts (no names or emails) on /admin. */
export async function sendParentWelcomeEmailsNow() {
  await requireAdminId();
  const result = await sendPendingParentWelcomes();
  const diag = await parentWelcomeDiagnostics();
  revalidatePath("/admin");
  const query = new URLSearchParams({
    welcome: "parent-run",
    attempted: num(result.attempted),
    sent: num(result.sent),
    failed: num(result.failed),
    notConfigured: num(result.notConfigured),
    eligible: num(diag.eligibleParents),
    welcomed: num(diag.eligibleWelcomed),
    notWelcomed: num(diag.eligibleNotWelcomed),
    emailConfigured: diag.emailConfigured ? "yes" : "no",
    db: diag.dbConfigured ? "yes" : "no",
  });
  redirect("/admin?" + query.toString());
}

function listField(formData: FormData, name: string): string[] {
  return formData.getAll(name).filter((value): value is string => typeof value === "string");
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** Admin-only. Confirms, then deletes one player and dependent rows. Does not delete the sign-in. */
export async function deleteAdminPlayer(formData: FormData) {
  await requireAdminId();
  const intent = adminPlayerDeleteIntent({
    playerId: field(formData, "playerId"),
    confirm: field(formData, "confirm"),
  });
  if (intent.action === "reject") redirect("/admin?tab=players&notice=player-missing");
  if (intent.action === "confirm") {
    redirect("/admin?tab=players&confirm=" + encodeURIComponent(intent.playerId));
  }
  const result = await deletePlayerByAdmin(intent.playerId);
  revalidatePath("/admin");
  revalidatePath("/coach/search");
  revalidatePath("/parent");
  revalidatePath("/players/" + intent.playerId);
  const notice = result.ok ? "player-deleted" : result.reason === "no-db" ? "player-no-db" : "player-missing";
  redirect("/admin?tab=players&notice=" + notice);
}

/**
 * Admin-only: post a Coach Needs Board Need on an approved coach's behalf (done-for-you Coach Needs),
 * only after the coach OK'd the wording. Same checks as POST /api/admin/needs.
 */
export async function postNeedOnBehalfAction(formData: FormData) {
  await requireAdminId();
  const { postNeedOnBehalf } = await import("@/lib/on-behalf-need");
  const result = await postNeedOnBehalf(
    { coachEmail: field(formData, "coachEmail") },
    {
      ageGroup: field(formData, "ageGroup"),
      positions: listField(formData, "positions"),
      skillLevels: listField(formData, "skillLevels"),
      state: field(formData, "state"),
      county: field(formData, "county"),
      eventName: field(formData, "eventName"),
      startsOn: field(formData, "startsOn"),
      endsOn: field(formData, "endsOn"),
      closesOn: field(formData, "closesOn"),
      playersNeeded: field(formData, "playersNeeded"),
      notes: field(formData, "notes"),
      neededBy: field(formData, "neededBy"),
      fillIn: field(formData, "fillIn") === "on",
      pickupEvent: field(formData, "pickupEvent"),
      spotsFilled: field(formData, "spotsFilled"),
    },
  );
  revalidatePath("/admin");
  const query = new URLSearchParams();
  if (result.ok) {
    revalidatePath("/board");
    query.set("onbehalf", "posted");
    query.set("needId", result.id);
  } else {
    query.set("onbehalf", "error");
    const messages = [result.error, ...Object.values(result.fieldErrors)].filter(Boolean).join(" ");
    query.set("onbehalfMsg", messages.slice(0, 400) || "Could not post the Need.");
  }
  redirect("/admin?" + query.toString() + "#on-behalf");
}
