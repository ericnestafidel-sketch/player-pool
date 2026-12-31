import { connection } from "next/server";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { newsEmailsOn } from "@/lib/announcement-mail";
import { updateCoachNewsEmails, updateNewPlayerAlerts } from "./actions";
import { CoachCard } from "@/components/coach-card";
import { CoachProfileForm } from "@/components/coach-profile-form";
import { coaches } from "@/db/schema";
import { getDb } from "@/db";
import { selectedAges, toPublicCoach } from "@/lib/coach-profile";
import { NEARBY_MILES } from "@/lib/county-distance";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach profile",
  robots: { index: false, follow: false },
};

export default function CoachProfilePage() {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.role !== "coach") redirect("/coach/apply");
  const db = getDb();
  if (!db) {
    return (
      <main className="form-wrap">
        <h1>Your team card</h1>
        <p>Database is not connected.</p>
      </main>
    );
  }
  const [row] = await db
    .select({
      teamName: coaches.teamName,
      organization: coaches.organization,
      agesCoached: coaches.agesCoached,
      yearsExperience: coaches.yearsExperience,
      status: coaches.status,
      foundingCoach: coaches.foundingCoach,
      foundingNumber: coaches.foundingNumber,
      newPlayerAlerts: coaches.newPlayerAlerts,
    })
    .from(coaches)
    .where(eq(coaches.userId, viewer.userId))
    .limit(1);
  if (!row) redirect("/coach/apply");
  const coach = toPublicCoach(row);
  const approved = row.status === "approved";
  return (
    <main className="form-wrap">
      <h1>Your team card</h1>
      <p className="lead">
        Parents see this card in an in-app message. Your email, phone, and address stay off it.
      </p>
      {approved ? (
        <CoachProfileForm
          key={`${row.teamName}|${row.organization}|${row.agesCoached}|${row.yearsExperience ?? ""}`}
          teamName={row.teamName}
          organization={row.organization}
          ages={selectedAges(row.agesCoached)}
          yearsExperience={row.yearsExperience}
          savedAges={row.agesCoached}
        />
      ) : (
        <p className="meta">Only approved coaches can edit this card.</p>
      )}
      <CoachCard coach={coach} />
      {approved ? <CoachNewsSettings userId={viewer.userId} /> : null}
      {approved ? (
        <section>
          <h2>New player emails</h2>
          <p className="meta">
            {row.newPlayerAlerts
              ? `On. We email you when a new player within about ${NEARBY_MILES} miles matches an open Need you posted. The email shows only age group, position, skill level, and county.`
              : "Off. You won't get an email when a new player matches an open Need you posted."}
          </p>
          <form action={updateNewPlayerAlerts}>
            <input type="hidden" name="enabled" value={row.newPlayerAlerts ? "false" : "true"} />
            <button type="submit">{row.newPlayerAlerts ? "Turn off new player emails" : "Turn on new player emails"}</button>
          </form>
        </section>
      ) : null}
    </main>
  );
}

async function CoachNewsSettings({ userId }: { userId: string }) {
  const newsOn = await newsEmailsOn(userId);
  if (newsOn === null) return null;
  return (
    <section>
      <h2>Player Pool news</h2>
      <p className="meta">
        {newsOn
          ? "On. Occasional Player Pool news and announcements. Turning this off does not change account emails or new-player alerts."
          : "Off. You won't get Player Pool news emails. Account emails and new-player alerts stay on."}
      </p>
      <form action={updateCoachNewsEmails}>
        <input type="hidden" name="enabled" value={newsOn ? "false" : "true"} />
        <button type="submit">{newsOn ? "Turn off Player Pool news" : "Turn on Player Pool news"}</button>
      </form>
    </section>
  );
}
