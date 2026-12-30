import { connection } from "next/server";
import { count, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { AdminQueueTabs, PlayersAdmin } from "./players-panel";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS } from "@/lib/coach-options";
import { ON_BEHALF_AGES, ON_BEHALF_STATES } from "@/lib/on-behalf-need";
import { postNeedOnBehalfAction, askForInfo, moderatePost, resendWelcomeEmail, sendParentWelcomeEmailsNow, sendWelcomeEmailsNow, reviewReport, reviewThreadReport, toggleFoundingCoach, updateCoachStatus } from "./actions";
import { CoachApprovalLogForm } from "@/components/coach-approval-log-form";
import { loadApprovalLogs } from "@/lib/coach-approval-log-store";
import { backfillApprovalLog } from "@/lib/coach-approval-log";
import { COACH_PROOF_REQUIREMENT } from "@/lib/coach-approval-copy";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { listOpenBoardReports } from "@/lib/board";
import { listOpenThreadReports } from "@/lib/threads";
import { ensureAdminRecord } from "@/lib/accounts";
import { coachMissingLinkFlag, coachProofLines } from "@/lib/coach-proof";
import { coachReferences, coaches, contactRequests, parents, profileViews, reports, users } from "@/db/schema";
import { DAILY_CONTACT_CAP } from "@/lib/message-text";
import { countContactRequests } from "@/lib/threads";
import { getDb } from "@/db";
import { displayGiven } from "@/lib/coach-profile";
import { formatLocation } from "@/lib/location";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { heardAboutLabel, signupSourceLabel } from "@/lib/signup-source";
import { approvalReferralNotes } from "@/lib/referral";
import { loadPickupAdminCounts } from "@/lib/cooperstown-pickup-store";
import { PICKUP_COACH_APPLY_PATH, PICKUP_LANDING_PATH } from "@/lib/cooperstown-pickup";

export const metadata: Metadata = {
  title: "Coach approvals",
  robots: { index: false, follow: false },
};

type Tab = "pending" | "approved" | "suspended" | "players";

type AdminParams = {
  tab?: string;
  notice?: string;
  welcome?: string;
  attempted?: string;
  sent?: string;
  failed?: string;
  notConfigured?: string;
  approved?: string;
  welcomed?: string;
  notWelcomed?: string;
  emailConfigured?: string;
  db?: string;
  outcome?: string;
  eligible?: string;
  onbehalf?: string;
  onbehalfMsg?: string;
  needId?: string;
  confirm?: string;
};

function countParam(value: string | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

const RESEND_MESSAGES: Record<string, string> = {
  sent: "Welcome email resent.",
  not_configured: "Not sent: email is not configured (RESEND_API_KEY or NOTIFY_FROM_EMAIL is missing).",
  failed: "Not sent: the email service returned an error. Try again later.",
  no_email: "Not sent: this coach has no email address on file.",
  skipped: "Not sent: this coach is not approved.",
  no_db: "Not sent: the database is not configured.",
};

function ParentWelcomeNotice({ params }: { params: AdminParams }) {
  if (params.welcome !== "parent-run") return null;
  return (
    <p className="meta">
      Parent welcome catch-up: tried {countParam(params.attempted)}, sent {countParam(params.sent)}, failed{" "}
      {countParam(params.failed)}
      {countParam(params.notConfigured) > 0 ? " (" + countParam(params.notConfigured) + " because email is not configured)" : ""}.
      Parents with a player: {countParam(params.eligible)}. Already welcomed: {countParam(params.welcomed)}. Not yet
      welcomed: {countParam(params.notWelcomed)}. Email configured: {params.emailConfigured === "yes" ? "yes" : "no"}.
      {params.db === "no" ? " Database is not configured." : ""}
    </p>
  );
}

/** Result of the admin welcome buttons. Counts only, parsed as numbers. */
function WelcomeNotice({ params }: { params: AdminParams }) {
  if (params.welcome === "resend") {
    const message = RESEND_MESSAGES[params.outcome ?? ""] ?? RESEND_MESSAGES["failed"];
    return <p className="meta">{message}</p>;
  }
  if (params.welcome !== "run") return null;
  return (
    <p className="meta">
      Welcome catch-up: tried {countParam(params.attempted)}, sent {countParam(params.sent)}, failed{" "}
      {countParam(params.failed)}
      {countParam(params.notConfigured) > 0 ? " (" + countParam(params.notConfigured) + " because email is not configured)" : ""}.
      Approved coaches: {countParam(params.approved)}. Already welcomed: {countParam(params.welcomed)}. Not yet
      welcomed: {countParam(params.notWelcomed)}. Email configured: {params.emailConfigured === "yes" ? "yes" : "no"}.
      {params.db === "no" ? " Database is not configured." : ""}
    </p>
  );
}

export default function AdminPage({
  searchParams,
}: {
  searchParams: Promise<AdminParams>;
}) {
  return (
    <Suspense fallback={<main className="admin">Loading the queue…</main>}>
      <Queue searchParams={searchParams} />
    </Suspense>
  );
}

function formatWhen(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Indiana/Indianapolis",
  }).format(value);
}

async function Queue({ searchParams }: { searchParams: Promise<AdminParams> }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const adminState = await ensureAdminRecord(viewer.userId);
  const params = await searchParams;
  const tab: Tab =
    params.tab === "approved" || params.tab === "suspended" || params.tab === "players"
      ? params.tab
      : "pending";
  const db = getDb();
  if (adminState === "denied") {
    return (
      <main className="admin">
        <h1>Coach approvals</h1>
        <p>This sign-in is allowed, but the admin record could not be saved. Sign out, sign back in, and open /admin again.</p>
      </main>
    );
  }
  if (!db || adminState === "no-db") {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Coach approvals</h1>
        <p>Connect Neon (`DATABASE_URL`) before the queue can load. No coach records are shown.</p>
      </main>
    );
  }
  if (tab === "players") {
    return <PlayersAdmin notice={params.notice} confirm={params.confirm} />;
  }

  const approver = alias(users, "approver");
  const [coachRows, referenceRows, reportRows, viewRows, contactTotal, boardReportRows, threadReportRows, todayRows] =
    await Promise.all([
    db
      .select({
        userId: coaches.userId,
        fullName: coaches.fullName,
        teamName: coaches.teamName,
        organization: coaches.organization,
        agesCoached: coaches.agesCoached,
        yearsExperience: coaches.yearsExperience,
        state: coaches.state,
        county: coaches.county,
        verifyUrl: coaches.verifyUrl,
        proofKind: coaches.proofKind,
        proofPlatform: coaches.proofPlatform,
        proofTeamId: coaches.proofTeamId,
        verifyByEmail: coaches.verifyByEmail,
        callRequested: coaches.callRequested,
        foundingCoach: coaches.foundingCoach,
        foundingNumber: coaches.foundingNumber,
        pickupCoach: coaches.pickupCoach,
        pickupInvite: coaches.pickupInvite,
        conductAgreedAt: coaches.conductAgreedAt,
        eligibilityAttestedAt: coaches.eligibilityAttestedAt,
        safetyRulesAgreedAt: coaches.safetyRulesAgreedAt,
        useNote: coaches.useNote,
        status: coaches.status,
        statusReason: coaches.statusReason,
        checklistTeamPage: coaches.checklistTeamPage,
        checklistOrg: coaches.checklistOrg,
        checklistConduct: coaches.checklistConduct,
        infoRequestNote: coaches.infoRequestNote,
        createdAt: coaches.createdAt,
        approvedAt: coaches.approvedAt,
        approvedBy: coaches.approvedBy,
        welcomeEmailedAt: coaches.welcomeEmailedAt,
        approverEmail: approver.email,
        email: users.email,
        phone: users.phone,
      })
      .from(coaches)
      .innerJoin(users, eq(users.id, coaches.userId))
      .leftJoin(approver, eq(approver.id, coaches.approvedBy))
      .orderBy(desc(coaches.createdAt)),
    db
      .select({
        coachId: coachReferences.coachId,
        name: coachReferences.name,
        role: coachReferences.role,
        teamOrg: coachReferences.teamOrg,
        contact: coachReferences.contact,
      })
      .from(coachReferences),
    db
      .select({
        id: reports.id,
        reason: reports.reason,
        createdAt: reports.createdAt,
        status: reports.status,
        coachName: coaches.fullName,
        coachStatus: coaches.status,
      })
      .from(reports)
      .innerJoin(coaches, eq(coaches.userId, reports.coachId))
      .orderBy(desc(reports.createdAt)),
    db
      .select({ coachId: profileViews.coachId, total: count() })
      .from(profileViews)
      .groupBy(profileViews.coachId),
    countContactRequests(),
    listOpenBoardReports(),
    listOpenThreadReports(),
    db
      .select({ coachId: contactRequests.coachId, total: count() })
      .from(contactRequests)
      .where(
        sql`(${contactRequests.createdAt} at time zone 'America/Indiana/Indianapolis')::date = (now() at time zone 'America/Indiana/Indianapolis')::date`,
      )
      .groupBy(contactRequests.coachId),
  ]);

  const referralNotes = await approvalReferralNotes(coachRows.map((row) => row.userId));
  const approvalLogs = await loadApprovalLogs();
  const views = new Map(viewRows.map((row) => [row.coachId, Number(row.total)]));
  const sentToday = new Map(todayRows.map((row) => [row.coachId, Number(row.total)]));
  const openReports = reportRows.filter((report) => report.status === "open");
  const counts = {
    pending: coachRows.filter((row) => row.status === "pending").length,
    approved: coachRows.filter((row) => row.status === "approved").length,
    suspended: coachRows.filter((row) => row.status === "suspended" || row.status === "denied").length,
  };
  const visible = coachRows.filter((row) => {
    if (tab === "pending") return row.status === "pending";
    if (tab === "approved") return row.status === "approved";
    return row.status === "suspended" || row.status === "denied";
  });

  return (
    <main className="admin">
      <AdminNav />
      {params.notice === "founding-full" ? (
        <p className="field-error">The {FOUNDING_COACH_LIMIT} founding coach spots are filled.</p>
      ) : null}
      {params.notice === "approve-failed" ? <p className="field-error">Could not approve this coach.</p> : null}
      <h1>Coach approvals</h1>
      <WelcomeNotice params={params} />
      <form action={sendWelcomeEmailsNow}>
        <button className="btn-info" type="submit">
          Send welcome emails now
        </button>
      </form>
      <form action={sendParentWelcomeEmailsNow}>
        <button className="btn-info" type="submit">
          Send parent welcome emails now
        </button>
      </form>
      <ParentWelcomeNotice params={params} />
      <OnBehalfNeedForm params={params} />
      <p className="meta">
        Sends the one-time welcome email to approved coaches who have not had it yet. Coaches already
        marked as welcomed are skipped; use &quot;Resend welcome&quot; on a coach to send it again.
      </p>
      <p className="meta">
        Hand-approve every coach before they can see profiles. {COACH_PROOF_REQUIREMENT} Current
        review looks the coach up on Facebook and online, checks a team website listing when one was
        given, and does a Google search. That review is not a background check. Any verified address in
        ADMIN_EMAILS, and any account with role admin, can use this queue. Email and phone on this
        screen are for your review only. They are not shown to parents or on player pages.
      </p>
      <div className="reports">
        <h3>Reports</h3>
        <p className="meta">Contact requests: {contactTotal}</p>
        {reportRows.length === 0 ? (
          <p className="meta" style={{ margin: 0 }}>
            No reports yet. When a parent files one, that coach is suspended in the same step.
          </p>
        ) : (
          reportRows.map((report) => (
            <div key={report.id} className="meta">
              <p>
                <b>
                  Parent report · {formatWhen(report.createdAt)} · {report.status}
                </b>{" "}
                — {report.coachName} ({report.coachStatus}). {report.reason}
              </p>
              {report.status === "open" ? (
                <div className="coach-actions">
                  <form action={reviewReport}>
                    <input type="hidden" name="reportId" value={report.id} />
                    <input type="hidden" name="decision" value="reinstate" />
                    <button className="btn-approve" type="submit">
                      Reinstate
                    </button>
                  </form>
                  <form action={reviewReport}>
                    <input type="hidden" name="reportId" value={report.id} />
                    <input type="hidden" name="decision" value="keep" />
                    <button className="btn-suspend" type="submit">
                      Hide and keep suspended
                    </button>
                  </form>
                </div>
              ) : null}
            </div>
          ))
        )}
        {openReports.length > 0 ? (
          <p className="meta">{openReports.length} open. Reinstate restores search and contact.</p>
        ) : null}
      </div>
      <div className="reports">
        <h3>Message reports</h3>
        {threadReportRows.length === 0 ? (
          <p className="meta">No open reports from coaches about a parent thread.</p>
        ) : (
          threadReportRows.map((report) => (
            <div key={report.id} className="meta">
              <p>
                <b>
                  {report.playerLabel} · {report.teamName} · {formatWhen(report.createdAt)}
                </b>{" "}
                — {report.reason}
              </p>
              <div className="coach-actions">
                <form action={reviewThreadReport}>
                  <input type="hidden" name="reportId" value={report.id} />
                  <input type="hidden" name="decision" value="hide" />
                  <button className="btn-info" type="submit">
                    Hide
                  </button>
                </form>
                <form action={reviewThreadReport}>
                  <input type="hidden" name="reportId" value={report.id} />
                  <input type="hidden" name="decision" value="suspend" />
                  <button className="btn-suspend" type="submit">
                    Suspend
                  </button>
                </form>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="reports">
        <h3>Board reports</h3>
        {boardReportRows.length === 0 ? (
          <p className="meta">No open reports on coach needs posts.</p>
        ) : (
          boardReportRows.map((report) => (
            <div key={report.id} className="meta">
              <p>
                <b>{report.teamName}</b> — {report.reason}
              </p>
              <div className="coach-actions">
                <form action={moderatePost}>
                  <input type="hidden" name="postId" value={report.postId} />
                  <input type="hidden" name="action" value="hide" />
                  <button className="btn-info" type="submit">
                    Hide
                  </button>
                </form>
                <form action={moderatePost}>
                  <input type="hidden" name="postId" value={report.postId} />
                  <input type="hidden" name="action" value="remove" />
                  <button className="btn-suspend" type="submit">
                    Remove
                  </button>
                </form>
              </div>
            </div>
          ))
        )}
      </div>
      <AdminQueueTabs tab={tab} counts={counts} />
      <div className="admin-grid">
        {visible.length === 0 ? <p className="meta">No coaches in this bucket.</p> : null}
        {visible.map((coach) => {
          const refs = referenceRows.filter((ref) => ref.coachId === coach.userId);
          const invited = referralNotes.get(coach.userId);
          const badge =
            coach.status === "approved" ? "badge-ok" : coach.status === "pending" ? "badge-pend" : "badge-bad";
          return (
            <article className="coach-card" key={coach.userId}>
              <h3>
                {coach.fullName.trim() || "Name not given"}{" "}
                <span className={`status-badge ${badge}`}>{coach.status}</span>
              </h3>
              <p className="meta">
                {coach.teamName} · {displayGiven(coach.organization)} · {coach.agesCoached}
                {coach.yearsExperience != null ? ` · ${coach.yearsExperience} years` : ""}
              </p>
              <p className="meta">
                {formatLocation(coach.county, coach.state)} · submitted {formatWhen(coach.createdAt)}
              </p>
              {coach.pickupCoach ? (
                <p className="status-badge badge-pend">
                  Pickup coach{coach.pickupInvite ? ` · invite ${coach.pickupInvite}` : ""} · hand-approve only
                </p>
              ) : null}
              {coach.approvedAt ? (
                <p className="meta">
                  Approved {formatWhen(coach.approvedAt)}
                  {coach.approverEmail ? ` by ${coach.approverEmail}` : ""}
                </p>
              ) : null}
              {coach.status === "approved" ? (
                <p className="meta">
                  Welcome email:{" "}
                  {coach.welcomeEmailedAt ? "sent " + formatWhen(coach.welcomeEmailedAt) : "Not sent"}
                </p>
              ) : null}
              <p className="meta">
                {coach.email} · {displayGiven(coach.phone)}
              </p>
              <p className="meta">Account id: {coach.userId}</p>
              {coach.status === "pending" && coachMissingLinkFlag(coach.verifyUrl) ? (
                <p className="field-error">{coachMissingLinkFlag(coach.verifyUrl)}</p>
              ) : null}
              <ProofList coach={coach} references={refs} />
              <CoachApprovalLogForm
                log={
                  approvalLogs.get(coach.userId) ??
                  backfillApprovalLog({
                    coachId: coach.userId,
                    fullName: coach.fullName,
                    teamName: coach.teamName,
                    county: coach.county,
                    state: coach.state,
                    email: coach.email,
                    approvedAt: coach.approvedAt,
                    approvedBy: coach.approvedBy,
                    verifyUrl: coach.verifyUrl,
                  })
                }
              />
              {invited ? (
                <>
                  <p className="meta">{invited.line}</p>
                  {invited.flags.map((flag) => (
                    <p className="field-error" key={flag}>
                      {flag}
                    </p>
                  ))}
                </>
              ) : null}
              {coach.foundingCoach ? (
                <p className="status-badge badge-founding">
                  Founding Coach{coach.foundingNumber ? ` #${coach.foundingNumber}` : ""}
                </p>
              ) : null}
              <p className="meta">
                <b>Why:</b> {displayGiven(coach.useNote)}
              </p>
              {coach.status === "pending" ? (
                <>
                  <ul className="checklist">
                    <li>
                      Checkboxes agreed:{" "}
                      {coach.conductAgreedAt && coach.eligibilityAttestedAt && coach.safetyRulesAgreedAt
                        ? "Yes"
                        : "No"}
                    </li>
                    <li>Call requested: {coach.callRequested ? "Yes" : "No"}</li>
                  </ul>
                  {coach.infoRequestNote ? (
                    <p className="meta">
                      <b>Ask-for-info note (emailed to the coach):</b> {coach.infoRequestNote}
                    </p>
                  ) : null}
                  <div className="coach-actions">
                    <form action={updateCoachStatus}>
                      <input type="hidden" name="coachId" value={coach.userId} />
                      <input type="hidden" name="status" value="approved" />
                      <button className="btn-approve" type="submit">
                        Approve
                      </button>
                    </form>
                    <form action={updateCoachStatus}>
                      <input type="hidden" name="coachId" value={coach.userId} />
                      <input type="hidden" name="status" value="denied" />
                      <input
                        className="reason-input"
                        name="reason"
                        placeholder="Deny reason"
                        aria-label="Deny reason"
                      />
                      <button className="btn-deny" type="submit">
                        Deny
                      </button>
                    </form>
                  </div>
                  <form className="form-actions" action={askForInfo}>
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <input name="note" placeholder="What else do you need?" aria-label="Request more info" />
                    <button className="btn-info" type="submit">
                      Save info request
                    </button>
                  </form>
                  <p className="meta">
                    Saving this emails the coach from alerts@player-pool.net and keeps the note on their
                    application.
                  </p>
                </>
              ) : null}
              {coach.status === "approved" ? (
                <>
                  <div className="stats-row">
                    <span className="stat">
                      Contact requests today: {sentToday.get(coach.userId) ?? 0}/{DAILY_CONTACT_CAP}
                    </span>
                    <span className="stat">Profiles viewed: {views.get(coach.userId) ?? 0}</span>
                  </div>
                  <form action={resendWelcomeEmail}>
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <button className="btn-info" type="submit">
                      Resend welcome
                    </button>
                  </form>
                  <form action={toggleFoundingCoach}>
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <input type="hidden" name="founding" value={coach.foundingCoach ? "false" : "true"} />
                    <button className="btn-info" type="submit">
                      {coach.foundingCoach ? "Remove founding badge" : "Mark founding coach"}
                    </button>
                  </form>
                  <form className="coach-actions" action={updateCoachStatus}>
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <input type="hidden" name="status" value="suspended" />
                    <input
                      className="reason-input"
                      name="reason"
                      placeholder="Suspend reason"
                      aria-label="Suspend reason"
                    />
                    <button className="btn-suspend" type="submit">
                      Suspend
                    </button>
                  </form>
                </>
              ) : null}
              {coach.status === "denied" || coach.status === "suspended" ? (
                <>
                  <p className="meta">
                    <b>Reason:</b> {coach.statusReason ?? "—"}
                  </p>
                  <form action={updateCoachStatus}>
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <input type="hidden" name="status" value="approved" />
                    <button className="btn-approve" type="submit">
                      Re-approve
                    </button>
                  </form>
                </>
              ) : null}
            </article>
          );
        })}
      </div>
      <SignupSources />
      <PickupAdminSection />
    </main>
  );
}

async function PickupAdminSection() {
  const counts = await loadPickupAdminCounts();
  return (
    <div className="reports" id="cooperstown-pickup">
      <h3>Cooperstown Pickup</h3>
      <p className="meta">
        Invite: <Link href={PICKUP_COACH_APPLY_PATH}>{PICKUP_COACH_APPLY_PATH}</Link>
        {" · "}
        Landing: <Link href={PICKUP_LANDING_PATH}>{PICKUP_LANDING_PATH}</Link>
      </p>
      <ul>
        <li>Pickup coach applies: {counts.coachApplies}</li>
        <li>Sign-up starts: {counts.signupStarts}</li>
        <li>Published pickup listings: {counts.publishedListings}</li>
        <li>
          Spots: {counts.spotsFilled} filled of {counts.spotsTotal} · {counts.spotsLeft} left
        </li>
      </ul>
      <p className="meta">Counts only. No player names or parent contact details.</p>
    </div>
  );
}

/** Counts only, grouped by source. No names or emails. */
async function SignupSources() {
  const db = getDb();
  if (!db) return null;
  let sourceRows: { source: string | null; total: number }[] = [];
  let heardRows: { heard: string | null; total: number }[] = [];
  try {
    [sourceRows, heardRows] = await Promise.all([
      db
        .select({ source: parents.signupSource, total: sql<number>`count(*)::int` })
        .from(parents)
        .groupBy(parents.signupSource),
      db
        .select({ heard: parents.heardAbout, total: sql<number>`count(*)::int` })
        .from(parents)
        .groupBy(parents.heardAbout),
    ]);
  } catch (error) {
    console.error("Could not load signup sources", error instanceof Error ? error.name : "");
    return null;
  }
  return (
    <div className="reports">
      <h3>Parent sign-up sources</h3>
      <p className="meta">Link source (for example the Perfect Game QR code at /pg):</p>
      <ul className="meta">
        {sourceRows.map((row) => (
          <li key={row.source ?? "none"}>
            {signupSourceLabel(row.source)}: {row.total}
          </li>
        ))}
      </ul>
      <p className="meta">“How did you hear about us?” answers:</p>
      <ul className="meta">
        {heardRows.map((row) => (
          <li key={row.heard ?? "none"}>
            {heardAboutLabel(row.heard)}: {row.total}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Done-for-you Coach Needs: post a Need under an approved coach's account after the coach OK'd the wording. */
function OnBehalfNeedForm({ params }: { params: AdminParams }) {
  return (
    <details className="section-card" id="on-behalf" open={params.onbehalf ? true : undefined}>
      <summary>Post a Need on a coach&apos;s behalf</summary>
      <p className="meta">
        Only after the coach said yes to the done-for-you offer, signed up, was hand-approved, and OK&apos;d the
        exact wording. Use the approved wording as-is. Indiana, Illinois, or Ohio; 8U&ndash;17U. County only: no town or city in the note.
      </p>
      {params.onbehalf === "posted" && params.needId ? (
        <p className="meta">
          Posted. <Link href={"/board/" + encodeURIComponent(params.needId)}>Open the Need</Link>
        </p>
      ) : null}
      {params.onbehalf === "error" ? <p className="field-error">{params.onbehalfMsg}</p> : null}
      <form action={postNeedOnBehalfAction}>
        <label htmlFor="ob-coachEmail">Coach account email</label>
        <input id="ob-coachEmail" name="coachEmail" type="email" required />
        <label htmlFor="ob-age">Age group</label>
        <select id="ob-age" name="ageGroup" required defaultValue="">
          <option value="" disabled>Choose</option>
          {ON_BEHALF_AGES.map((age) => (
            <option key={age} value={age}>{age}</option>
          ))}
        </select>
        <fieldset>
          <legend>Positions</legend>
          {BASEBALL_POSITIONS.map((position) => (
            <label key={position}>
              <input type="checkbox" name="positions" value={position} /> {position}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>USSSA level (optional, up to two)</legend>
          {BASEBALL_LEVELS.map((level) => (
            <label key={level}>
              <input type="checkbox" name="skillLevels" value={level} /> {level}
            </label>
          ))}
        </fieldset>
        <p className="meta">Optional. Leave unchecked if this Need is not limited to a USSSA level.</p>
        <label className="check">
          <input type="checkbox" name="pickupEvent" value="cooperstown-july14" />
          <span>Cooperstown Pickup Need (July 14–20, 2027). Use NY and Otsego. The coach must be the approved pickup coach.</span>
        </label>
        <label htmlFor="ob-state">State</label>
        <select id="ob-state" name="state" required defaultValue="IN">
          {ON_BEHALF_STATES.map((state) => (
            <option key={state} value={state}>{state}</option>
          ))}
          <option value="NY">NY</option>
        </select>
        <label htmlFor="ob-county">County</label>
        <input id="ob-county" name="county" required />
        <label htmlFor="ob-spots">Spots filled (Cooperstown Pickup only)</label>
        <input id="ob-spots" name="spotsFilled" type="number" min={0} max={99} defaultValue={0} />
        <label htmlFor="ob-event">Tournament or tryout name (optional)</label>
        <input id="ob-event" name="eventName" maxLength={80} />
        <label htmlFor="ob-start">Start date</label>
        <input id="ob-start" name="startsOn" type="date" required />
        <label htmlFor="ob-end">End date</label>
        <input id="ob-end" name="endsOn" type="date" required />
        <label htmlFor="ob-close">Close date (optional, defaults to the day before the start)</label>
        <input id="ob-close" name="closesOn" type="date" />
        <label htmlFor="ob-players">Players needed</label>
        <input id="ob-players" name="playersNeeded" type="number" min={1} max={99} defaultValue={1} required />
        <label htmlFor="ob-notes">Note (approved wording)</label>
        <textarea id="ob-notes" name="notes" maxLength={500} rows={3} />
        <button className="btn navy" type="submit">Post Need for this coach</button>
      </form>
    </details>
  );
}

function ProofList({
  coach,
  references,
}: {
  coach: {
    verifyUrl: string | null;
    proofPlatform: string | null;
    proofTeamId: string | null;
    verifyByEmail: boolean;
    callRequested: boolean;
  };
  references: { name: string; role: string; contact: string }[];
}) {
  const lines = coachProofLines({
    verifyUrl: coach.verifyUrl,
    proofPlatform: coach.proofPlatform,
    proofTeamId: coach.proofTeamId,
    verifyByEmail: coach.verifyByEmail,
    references,
  });
  return (
    <div>
      <p className="meta">
        <b>Proof</b>
        {coach.callRequested ? " · Call requested" : ""}
      </p>
      {lines.length === 0 ? <p className="meta">No link given, verify manually.</p> : null}
      <ul>
        {lines.map((line) => (
          <li key={`${line.label}:${line.value}`}>
            {line.label}:{" "}
            {line.href ? (
              <a href={line.href} target="_blank" rel="noreferrer">
                {line.value}
              </a>
            ) : (
              line.value
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
