import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { CLERK_EMAIL_LINK_DASHBOARD_SETTING } from "@/lib/clerk-email-link";
import { formatCompletionRate, FUNNEL_DEDUPE_NOTE, FUNNEL_JUDGING_FLOOR, JANUARY_ADS_GATE } from "@/lib/funnel";
import type { FunnelStepConversion } from "@/lib/funnel";
import { loadFunnelSummary } from "@/lib/funnel-store";
import type { FunnelAudienceTotals } from "@/lib/funnel";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { sendRescueEmails } from "./actions";
import { loadPickupAdminCounts } from "@/lib/cooperstown-pickup-store";
import { countDraftResumeReminders } from "@/lib/draft-store";
import {
  countBoardStickyCtaClicks,
  countFinishLaterRequests,
  countResumeLinkClicks,
  loadCoachLoopFunnel,
} from "@/lib/funnel-store";
import { loadAdminMetroRequests } from "@/lib/metro-request-store";

export const metadata: Metadata = {
  title: "Signup funnel",
  robots: { index: false, follow: false },
};

export default function FunnelPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; sent?: string; skipped?: string }>;
}) {
  return (
    <Suspense fallback={<main className="admin">Loading funnel…</main>}>
      <Funnel searchParams={searchParams} />
    </Suspense>
  );
}

function Totals({ title, totals, activation }: { title: string; totals: FunnelAudienceTotals; activation: string }) {
  return (
    <section className="section-card">
      <h2>{title}</h2>
      <p>
        Completion rate: <strong>{formatCompletionRate(totals.completionRate)}</strong> ({activation})
      </p>
      <ul>
        <li>Starts: {totals.starts}</li>
        <li>Accounts created: {totals.accountCreated}</li>
        <li>Listings visible: {totals.listingVisible}</li>
        <li>Coaches approved: {totals.coachApproved}</li>
        <li>First searches: {totals.firstSearch}</li>
      </ul>
      {totals.steps.length > 0 ? (
        <>
          <h3>Draft-first steps</h3>
          <ul>
            {totals.steps.map((row: FunnelStepConversion) => (
              <li key={row.step}>
                {row.step}: {row.sessions}
                {row.conversionFromPrevious === null
                  ? ""
                  : ` · ${formatCompletionRate(row.conversionFromPrevious)} from previous`}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h3>Drop-off</h3>
      {totals.dropoff.length === 0 ? <p className="meta">No unfinished starts.</p> : null}
      <ul>
        {totals.dropoff.map((row) => (
          <li key={row.step}>
            {row.step}: {row.sessions}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Funnel({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; sent?: string; skipped?: string }>;
}) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const allowed = viewer.role === "admin" || (await clerkSaysAdmin(viewer.userId));
  if (!allowed) redirect("/");
  const adminState = await ensureAdminRecord(viewer.userId);
  const params = await searchParams;
  if (adminState !== "ready") {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Signup funnel</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const [summary, pickup, resumeSent, resumeClicks, finishLaterRequests, coachLoop, metros, boardStickyClicks] =
    await Promise.all([
      loadFunnelSummary(),
      loadPickupAdminCounts(),
      countDraftResumeReminders(),
      countResumeLinkClicks(),
      countFinishLaterRequests(),
      loadCoachLoopFunnel(),
      loadAdminMetroRequests(),
      countBoardStickyCtaClicks(),
    ]);
  const misroutedMetros = metros?.rows.filter((row) => row.misrouted).length ?? 0;
  return (
    <main className="admin">
      <AdminNav />
      <h1>Signup funnel</h1>
      <section className="section-card" id="cooperstown-pickup">
        <h2>Cooperstown Pickup</h2>
        <ul>
          <li>Pickup coach applies: {pickup.coachApplies}</li>
          <li>Sign-up starts: {pickup.signupStarts}</li>
          <li>Published pickup listings: {pickup.publishedListings}</li>
          <li>
            Spots: {pickup.spotsFilled} filled of {pickup.spotsTotal} · {pickup.spotsLeft} left
          </li>
        </ul>
        <p className="meta">Counts only. No player names or parent contact details.</p>
      </section>
      <section className="section-card" id="board-sticky">
        <h2>Coach Needs Board</h2>
        <ul>
          <li>Board sticky List your player clicks: {boardStickyClicks}</li>
        </ul>
        <p className="meta">Anonymous session count only. No child name, Player #, email, or phone.</p>
      </section>
      <section className="section-card" id="coach-landing">
        <h2>Coach landing and metro requests</h2>
        <ul>
          <li>Coaches page views: {coachLoop?.coachesView ?? 0}</li>
          <li>Create-account CTA clicks: {coachLoop?.coachesCtaClick ?? 0}</li>
          <li>Request-metro views: {coachLoop?.requestMetroView ?? 0}</li>
          <li>Request-metro submits: {coachLoop?.requestMetroSubmit ?? 0}</li>
          <li>In-state metro submits: {coachLoop?.requestMetroInState ?? 0}</li>
          <li>Coach apply views: {coachLoop?.coachApplyView ?? 0}</li>
          <li>Coach accounts created: {coachLoop?.coachAccountCreated ?? 0}</li>
          <li>Coach applications submitted: {coachLoop?.coachApplicationSubmitted ?? 0}</li>
          <li>Stored misrouted metro rows: {misroutedMetros}</li>
        </ul>
        <p className="meta">
          Counts only. No email, metro city, or child information. After the in-state guardrail, in-state
          metro submits should be 0. Any later in-state submit is a bug.
        </p>
      </section>
      <p className="lead">
        Counts are anonymous and split by parent and coach. TEST profiles are excluded. Activation is a
        visible listing for a parent, and the first search after approval for a coach. Parent
        &quot;Starts&quot; still counts a `/sign-up` load. From December 22, 2026 that load is Screen 1
        (`draft_start`), so the old start definition stays comparable. Later draft-first steps are listed
        separately with conversion from the previous step.
      </p>
      <section className="section-card">
        <h2>Judging notes</h2>
        <p>{FUNNEL_DEDUPE_NOTE}</p>
        <p>{FUNNEL_JUDGING_FLOOR.note}</p>
        <p>{JANUARY_ADS_GATE.note}</p>
        <p className="meta">
          Mystery-shop the full flow when you ask for it. There is no scheduled check. TEST profiles never
          count toward the free 100.
        </p>
      </section>
      {params.notice === "rescue" ? (
        <p className="meta">
          Rescue emails sent: {params.sent ?? "0"}. Skipped: {params.skipped ?? "0"}.
        </p>
      ) : null}
      {summary ? (
        <>
          <Totals title="Parents" totals={summary.parent} activation="listing visible / starts" />
          <Totals title="Coaches" totals={summary.coach} activation="first search / starts" />
        </>
      ) : (
        <p>Connect the database before these totals can load.</p>
      )}
      <section className="section-card">
        <h2>Preview resume reminders</h2>
        <ul>
          <li>Resume emails sent: {resumeSent.sent}</li>
          <li>Resume links clicked: {resumeClicks}</li>
          <li>Finish-later email requests: {finishLaterRequests}</li>
        </ul>
        <p className="meta">
          One unfinished-listing email per draft. A parent can ask for that private link on the preview
          before Publish. If they do not ask, we wait at least an hour after an email is saved, then send
          on the next scheduled job. A requested link counts as that one email, so we do not send another
          reminder on top. Counts only. No child name or contact info.
        </p>
      </section>
      <section className="section-card">
        <h2>Unfinished sign-ups</h2>
        <p className="meta">
          One rescue email, only when the person checked the box, the purpose was logged, and they have not
          unsubscribed or finished. This button is the send. Nothing sends on a schedule.
        </p>
        <form action={sendRescueEmails}>
          <button className="btn navy" type="submit">
            Send due rescue emails
          </button>
        </form>
      </section>
      <section className="section-card">
        <h2>Email link sign-in</h2>
        <p>
          The app is ready for one passwordless route: Clerk&apos;s email link. Turn this on in the Clerk
          dashboard. Do not turn on a social login for this test.
        </p>
        <p className="meta">{CLERK_EMAIL_LINK_DASHBOARD_SETTING}</p>
      </section>
      <section className="section-card">
        <h2>Clarity</h2>
        <p>
          Microsoft Clarity is built and waiting on legal review. It stays off until CLARITY_PROJECT_ID is
          set and CLARITY_LEGAL_REVIEW is approved. It then loads only on public marketing pages for
          signed-out visitors, with all text and inputs masked.
        </p>
      </section>
    </main>
  );
}
