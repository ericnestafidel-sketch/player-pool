import Link from "next/link";
import { NightNeedCard } from "@/components/night-need-card";
import type { PublicNeed } from "@/lib/board";
import { withRedirect } from "@/lib/redirects";

/**
 * One open Need for a signed-out visitor. Server component only: it receives a PublicNeed, which has
 * the nine structured fields and nothing else (no id, no team or coach, no contact, no town).
 */
export function PublicNeedCard({
  need,
  listPlayerHref = "/sign-up",
}: {
  need: PublicNeed;
  listPlayerHref?: string;
}) {
  return (
    <NightNeedCard
      ageGroup={need.ageGroup}
      positions={need.positions}
      skillLevels={need.skillLevels}
      county={need.county}
      state={need.state}
      season={need.season}
      startsOn={need.startsOn}
      endsOn={need.endsOn}
      playersNeeded={need.playersNeeded}
      pickupEvent={need.pickupEvent}
      note={need.note}
      actions={
        <>
          <Link className="btn" href={withRedirect("/sign-in", "/board")}>
            Sign in to apply
          </Link>
          <Link className="btn ghost" href={listPlayerHref}>
            List my player
          </Link>
        </>
      }
    />
  );
}
