import Link from "next/link";
import { NightNeedCard } from "@/components/night-need-card";
import type { NeedSummaryData } from "@/components/need-summary";
import { seasonLabelForDate } from "@/lib/board";

/**
 * One Need on the signed-in board. A filled or closed Need is greyed out and has no link, except for
 * the coach who posted it. The card never shows a team or coach name.
 */
export function NeedCard({
  id,
  need,
  mine,
  notes,
  audience,
}: {
  id: string;
  need: NeedSummaryData;
  mine: boolean;
  notes: string | null;
  audience: "parent" | "other";
}) {
  const inactive = need.needState !== "open";
  const href = !inactive || mine ? "/board/" + id : null;
  const apply = audience === "parent" && !mine && !inactive;
  return (
    <NightNeedCard
      ageGroup={need.ageGroup}
      positions={need.positions}
      skillLevels={need.skillLevels}
      county={need.county}
      state={need.state}
      season={seasonLabelForDate(need.startsOn)}
      eventName={need.eventName}
      startsOn={need.startsOn}
      endsOn={need.endsOn}
      closesOn={need.closesOn}
      playersNeeded={need.playersNeeded}
      pickupEvent={need.pickupEvent}
      note={notes}
      needState={need.needState}
      mine={mine}
      heading={inactive ? "h3" : "h2"}
      actions={
        href ? (
          apply ? (
            <>
              <Link className="btn" href={href + "#apply"}>
                Apply with a Player #
              </Link>
              <Link className="btn ghost" href="/parent">
                Your players
              </Link>
            </>
          ) : (
            <Link className="night-text-link" href={href}>
              {mine ? "Open your post" : "Open need"}
            </Link>
          )
        ) : null
      }
    />
  );
}
