import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PixelEvent } from "@/components/meta-pixel";
import { PlayerCard } from "@/components/player-card";
import { metaPixelId, PIXEL_EVENTS } from "@/lib/meta-pixel";
import { isPlayerId, readPublicPlayer } from "@/lib/player-access";
import { getRequestViewer, usesParentArea } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Player listed",
  robots: { index: false, follow: false },
};

export default function ListedPage({
  searchParams,
}: {
  searchParams: Promise<{ player?: string }>;
}) {
  return (
    <Suspense fallback={<main className="draft-preview">Loading…</main>}>
      <Listed searchParams={searchParams} />
    </Suspense>
  );
}

async function Listed({ searchParams }: { searchParams: Promise<{ player?: string }> }) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  if (!usesParentArea(viewer)) redirect("/");
  const playerId = (await searchParams).player ?? "";
  if (!isPlayerId(playerId)) redirect("/parent");
  const player = await readPublicPlayer(viewer, playerId, "edit");
  if (!player) redirect("/parent");
  const pixelOn = Boolean(metaPixelId());
  const pixelParams = { age_group: player.ageGroup, county: player.county, state: player.state };
  return (
    <main className="draft-preview">
      {pixelOn ? (
        <>
          <PixelEvent
            storageKey="pp_fb_complete_registration"
            kind="track"
            event={PIXEL_EVENTS.completeRegistration}
          />
          <PixelEvent
            storageKey="pp_fb_player_profile_complete"
            kind="trackCustom"
            event={PIXEL_EVENTS.playerProfileComplete}
            params={pixelParams}
          />
        </>
      ) : null}
      <h1>{player.label} is listed</h1>
      <p className="draft-preview-lead">This is what approved coaches see.</p>
      <PlayerCard player={player} />
      <p>We&apos;ll email you when a team near you needs a {player.ageGroup} player.</p>
      <p>
        You can edit, pause, or remove this listing any time from{" "}
        <Link href={`/parent/player/${player.id}`}>your player page</Link> or the{" "}
        <Link href="/parent">parent dashboard</Link>.
      </p>
      <p>
        Optional next step: add highlight videos, stats, or notes on the{" "}
        <Link href={`/parent/player/${player.id}`}>edit page</Link>.
      </p>
    </main>
  );
}
