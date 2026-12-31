import { connection } from "next/server";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DeletePlayerButton } from "@/components/delete-player-button";
import { PlayerCard } from "@/components/player-card";
import { ViewerList } from "@/components/viewer-list";
import { AdminNav } from "@/components/admin-nav";
import { PlayerSignupCallToAction, PlayerSignupUnavailable } from "@/components/player-signup-gate";
import { playerSignupStatus } from "@/lib/signup-access";
import { PROMO_CODE } from "@/lib/pricing";
import { claimParent, ensureParentProfile } from "@/lib/accounts";
import { ListingStatus } from "@/components/listing-status";
import { listParentPlayers, type ParentPlayer } from "@/lib/player-store";
import { unreadNeedAlertCount } from "@/lib/board";
import { NEARBY_MILES } from "@/lib/county-distance";
import { listingsForParent, type PlayerListing } from "@/lib/stripe-billing";
import { parents } from "@/db/schema";
import { getDb } from "@/db";
import { newsEmailsOn } from "@/lib/announcement-mail";
import { getRequestViewer } from "@/lib/viewer";
import { pausePlayer } from "./player/actions";
import { confirmParent, updateParentNeedAlerts, updateParentNewsEmails } from "./actions";
import { DeleteAccountForm } from "@/components/delete-account-form";

export const metadata: Metadata = { title: "Your players", robots: { index: false, follow: false } };

export default function ParentPage() {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <ParentHome />
    </Suspense>
  );
}

async function ParentHome() {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.role === "coach" || viewer.signupIntent === "coach") redirect("/coach/apply");
  if (!getDb()) {
    return (
      <main className="parent-panel">
        <h1>Parent dashboard</h1>
        <p className="lead">
          Neon is not connected yet, so player profiles cannot be saved. No child data is stored.
        </p>
      </main>
    );
  }
  if (viewer.role === "admin") {
    const ready = await ensureParentProfile(viewer.userId);
    if (!ready.ok) {
      return (
        <main className="parent-panel">
          <AdminNav />
          <h1>Parent view</h1>
          <p className="field-error">{ready.error}</p>
        </main>
      );
    }
  }
  const signupStatus = await playerSignupStatus();
  if (signupStatus !== "open" && viewer.role !== "admin" && viewer.role !== "parent") {
    return <PlayerSignupUnavailable status={signupStatus} />;
  }
  if (viewer.role === null && viewer.signupIntent === "parent") {
    const claimed = await claimParent(viewer);
    if (!claimed.ok) {
      return (
        <main className="parent-panel">
          <h1>Parent dashboard</h1>
          <p className="field-error">{claimed.error}</p>
        </main>
      );
    }
  }
  if (viewer.role === null && viewer.signupIntent !== "parent") {
    return (
      <main className="parent-panel">
        <h1>Finish parent setup</h1>
        <p className="lead">
          This login is not a parent account yet. Only a parent or legal guardian can list a player.
          Children cannot create accounts.
        </p>
        <form action={confirmParent}>
          <button className="btn gold" type="submit">
            I am the parent or guardian
          </button>
        </form>
        <p className="meta">
          Coaches should <Link href="/coach/apply">request access</Link> with a coach login instead.
        </p>
      </main>
    );
  }
  const [roster, listings, needAlerts, needEmailsOn, newsOn] = await Promise.all([
    listParentPlayers(viewer.userId),
    listingsForParent(viewer.userId),
    viewer.role === "parent" ? unreadNeedAlertCount(viewer.userId) : Promise.resolve(0),
    viewer.role === "parent" ? parentNeedEmailsOn(viewer.userId) : Promise.resolve(null),
    viewer.role === "parent" ? newsEmailsOn(viewer.userId) : Promise.resolve(null),
  ]);
  return (
    <main className="parent-panel">
      {viewer.role === "admin" ? <AdminNav /> : null}
      <h1>{viewer.role === "admin" ? "Parent view" : "Your players"}</h1>
      {viewer.role === "parent" && viewer.emailVerified ? (
        <p className="status-badge badge-ok">Verified parent</p>
      ) : null}
      {needAlerts > 0 ? (
        <p>
          <Link href="/board">You have a new matching Need on Player Pool</Link>
        </p>
      ) : null}
      <p className="lead">
        Each player is shown to approved coaches as a number, plus state and county. Pause hides a
        profile. Delete removes it and Player Pool purges the record within 30 days.
      </p>
      {viewer.role === "admin" ? (
        <p className="hint">
          You are still an admin. Players you add here are marked Admin test, stay out of real coach
          search, and do not use {PROMO_CODE}. Delete them when you are done testing.
        </p>
      ) : null}
      <p>
        {viewer.role === "admin" ? (
          <Link className="btn gold" href="/parent/player/new">
            Add a player
          </Link>
        ) : (
          <PlayerSignupCallToAction href="/parent/player/new" status={signupStatus}>
            Add a player
          </PlayerSignupCallToAction>
        )}
      </p>
      {roster.length === 0 ? (
        <div className="hint">
          No players yet. Add a profile with age group, positions, and a county. Do not enter a name,
          town, address, email, or phone.
        </div>
      ) : (
        <div className="stack">
          {roster.map((entry) => (
            <RosterCard
              key={entry.player.id}
              entry={entry}
              listing={listings.get(entry.player.id) ?? null}
            />
          ))}
        </div>
      )}
      <p>
        <Link href="/board">Coach Needs Board</Link>
      </p>
      <p>
        <Link href="/parent/inbox">Messages from coaches</Link>
      </p>
      {needEmailsOn === null ? null : (
        <section>
          <h2>Need emails</h2>
          <p className="meta">
            {needEmailsOn
              ? `On. We email you when a Need within about ${NEARBY_MILES} miles matches your player's age group and position, including when you add a player who matches an open Need. The email does not name your child, and it does not include a coach's or team's email or phone.`
              : "Off. You won't get an email when a new Need matches your player."}
          </p>
          <form action={updateParentNeedAlerts}>
            <input type="hidden" name="enabled" value={needEmailsOn ? "false" : "true"} />
            <button type="submit">{needEmailsOn ? "Turn off Need emails" : "Turn on Need emails"}</button>
          </form>
        </section>
      )}
      {newsOn === null ? null : (
        <section>
          <h2>Player Pool news</h2>
          <p className="meta">
            {newsOn
              ? "On. Occasional Player Pool news and announcements. Turning this off does not change account emails or Need alerts."
              : "Off. You won't get Player Pool news emails. Account emails and Need alerts stay on."}
          </p>
          <form action={updateParentNewsEmails}>
            <input type="hidden" name="enabled" value={newsOn ? "false" : "true"} />
            <button type="submit">{newsOn ? "Turn off Player Pool news" : "Turn on Player Pool news"}</button>
          </form>
        </section>
      )}
      {viewer.role === "parent" ? <DeleteAccountForm /> : null}
    </main>
  );
}

async function parentNeedEmailsOn(userId: string): Promise<boolean | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ needAlerts: parents.needAlerts })
    .from(parents)
    .where(eq(parents.userId, userId))
    .limit(1);
  return row ? row.needAlerts : null;
}

function RosterCard({
  entry,
  listing,
}: {
  entry: ParentPlayer;
  listing: PlayerListing | null;
}) {
  return (
    <section className="section-card">
      <PlayerCard
        player={entry.player}
        highlightFresh={entry.highlightFresh}
        weekends={entry.weekends}
        href={`/parent/player/${entry.player.id}`}
      />
      <ListingStatus listing={listing} />
      <div className="roster-actions">
        <Link className="btn navy" href={`/parent/player/${entry.player.id}`}>
          Edit
        </Link>
        <form action={pausePlayer}>
          <input type="hidden" name="playerId" value={entry.player.id} />
          <input type="hidden" name="paused" value={entry.player.paused ? "false" : "true"} />
          <button className="btn btn-outline" type="submit">
            {entry.player.paused ? "Show in search" : "Pause profile"}
          </button>
        </form>
        <DeletePlayerButton playerId={entry.player.id} />
      </div>
      <h3>Coaches who viewed</h3>
      <ViewerList viewers={entry.viewers} returnTo="/parent" />
    </section>
  );
}
