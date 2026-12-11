import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { ensureAdminRecord } from "@/lib/accounts";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { loadReferralAdmin } from "@/lib/referral";
import { clerkSaysAdmin, getRequestViewer } from "@/lib/viewer";
import { matchReferral, revokeReferralCredit } from "./actions";

export const metadata: Metadata = {
  title: "Coach referrals",
  robots: { index: false, follow: false },
};

const NOTICES: Record<string, string> = {
  revoked: "Credit revoked.",
  "revoke-failed": "That credit could not be revoked. Check the reason and status.",
  matched: "Attribution saved. It cannot be changed.",
  "match-failed": "That match was not saved. Check the invite code, the account id, and the reason.",
};

export default function ReferralsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <Suspense fallback={<main className="admin">Loading referrals…</main>}>
      <Referrals searchParams={searchParams} />
    </Suspense>
  );
}

async function Referrals({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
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
        <h1>Coach referrals</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  const data = await loadReferralAdmin();
  if (!data) {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Coach referrals</h1>
        <p>Connect the database before this view can load.</p>
      </main>
    );
  }
  return (
    <main className="admin">
      <AdminNav />
      <p className="meta">
        <Link href="/admin">Coach approvals</Link>
      </p>
      <h1>Coach referrals</h1>
      {params.notice && NOTICES[params.notice] ? <p className="meta">{NOTICES[params.notice]}</p> : null}
      <p className="meta">{data.shareNote}</p>
      <section className="section-card">
        <h2>Metrics</h2>
        <p>Invite links issued: {data.invitesIssued}</p>
        <p>Copy link clicks: {data.copyLinkClicks}</p>
        <p>Copy message clicks: {data.copyMessageClicks}</p>
        <p>Referred coach-access requests: {data.referredRequests}</p>
        <p>Approved referred coaches: {data.approvedReferred}</p>
        <p>First Needs posted by referred coaches: {data.firstNeeds}</p>
        <p>Holds cleared: {data.holdsCleared}</p>
        <p>
          Founding Coach spots remaining: {data.spotsRemaining} of {FOUNDING_COACH_LIMIT}
          {data.capFilledAt ? ` · cap filled ${data.capFilledAt}` : ""}
        </p>
        {data.credits.length === 0 ? <p>No credits yet.</p> : null}
        {data.credits.map((row) => (
          <p key={row.status}>
            Credits {row.status}: {row.total}
          </p>
        ))}
        <p className="meta">Redeemed stays at 0 until paid listings launch. That is expected.</p>
      </section>
      <section className="section-card">
        <h2>Manual match</h2>
        <p className="meta">
          Use this when the invite link was lost. It sets the attribution once. It does not match by email on its own,
          and it blocks a coach attributing themselves.
        </p>
        <form action={matchReferral} className="form-actions">
          <label htmlFor="referredCoachId">Referred coach account id</label>
          <input id="referredCoachId" name="referredCoachId" required />
          <label htmlFor="inviteCode">Referring coach invite code</label>
          <input id="inviteCode" name="inviteCode" required placeholder="coach-xxxxxxxxxx" />
          <label htmlFor="match-reason">Why this match</label>
          <input id="match-reason" name="reason" required minLength={4} />
          <button className="btn navy" type="submit">
            Save attribution
          </button>
        </form>
      </section>
      <section className="section-card">
        <h2>Invite links</h2>
        {data.invites.length === 0 ? <p className="meta">No invite links yet. They are issued when a coach is approved.</p> : null}
        {data.invites.map((invite) => (
          <p className="meta" key={invite.coachId}>
            {invite.name} · coach-{invite.code} · {invite.issuedAt} · {invite.status} · {invite.coachId}
          </p>
        ))}
      </section>
      <section className="section-card">
        <h2>Attributions</h2>
        {data.attributions.length === 0 ? <p className="meta">No attributions yet.</p> : null}
        {data.attributions.map((row) => (
          <div key={row.referredId}>
            <p>
              {row.referrerName} → {row.referredName} · {row.source} · {row.at}
            </p>
            <p className="meta">
              Referrer {row.referrerId} · referred {row.referredId}
            </p>
            {row.flags.map((flag) => (
              <p className="field-error" key={flag}>
                {flag}
              </p>
            ))}
          </div>
        ))}
      </section>
      <section className="section-card">
        <h2>Credits</h2>
        {data.creditRows.length === 0 ? <p className="meta">No credits yet.</p> : null}
        {data.creditRows.map((credit) => (
          <form key={credit.id} action={revokeReferralCredit} className="form-actions">
            <p>
              {credit.ownerName} · {credit.kind} · {credit.status} · from {credit.referredName}
              {credit.assignedEmail ? ` · family ${credit.assignedEmail}` : ""} · expires {credit.expiresAt}
            </p>
            <input type="hidden" name="creditId" value={credit.id} />
            <label htmlFor={`reason-${credit.id}`}>Revoke reason</label>
            <input id={`reason-${credit.id}`} name="reason" placeholder="Reason" aria-label="Revoke reason" />
            <button className="btn-deny" type="submit">
              Revoke
            </button>
          </form>
        ))}
      </section>
      <section className="section-card">
        <h2>Recent events</h2>
        <p className="meta">Append-only. A correction is a new event.</p>
        {data.events.map((event) => (
          <p className="meta" key={event.id}>
            {event.at} · {event.type} · {event.actorType} · {event.detail}
          </p>
        ))}
      </section>
    </main>
  );
}
