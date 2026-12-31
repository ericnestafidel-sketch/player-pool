import { connection } from "next/server";
import Link from "next/link";
import { countOpenNeeds, listOpenNeedHighlights, type OpenNeedHighlight } from "@/lib/board";
import {
  isNeededSoonUrgent,
  neededSoonDateLabel,
  neededSoonFillInBadge,
  neededSoonPositionLabel,
  seeAllOpeningsCopy,
  selectNeededSoon,
} from "@/lib/need-highlights";
import { needPlaceLabel } from "@/components/night-need-card";

/** One homepage Needed soon card. Urgent dates and fill-in badges stay county/state only. */
export function NeededSoonCard({ need, now = new Date() }: { need: OpenNeedHighlight; now?: Date }) {
  const position = neededSoonPositionLabel(need.positions);
  const date = neededSoonDateLabel(need, now);
  const urgent = isNeededSoonUrgent(need.neededBy, now);
  const badge = neededSoonFillInBadge(need, now);
  return (
    <Link className={urgent ? "needed-soon-card is-urgent" : "needed-soon-card"} href={`/board/${need.id}`}>
      <p className="needed-soon-age">
        {need.ageGroup}
        {badge ? (
          <span className={badge.urgent ? "needed-soon-badge is-urgent" : "needed-soon-badge"}>{badge.label}</span>
        ) : null}
      </p>
      <p className="needed-soon-place">{needPlaceLabel(need.county, need.state)}</p>
      <p className="needed-soon-meta">
        {need.playersNeeded === 1 ? "1 player needed" : `${need.playersNeeded} players needed`}
        {position ? ` · ${position}` : ""}
      </p>
      {date ? <p className={urgent ? "needed-soon-date is-urgent" : "needed-soon-date"}>{date}</p> : null}
    </Link>
  );
}

/** Compact homepage strip under the hero. Hidden when there are no open public Needs. */
export async function NeededSoon() {
  await connection();
  const now = new Date();
  const [count, needs] = await Promise.all([countOpenNeeds(), listOpenNeedHighlights()]);
  const cards = selectNeededSoon(needs, now);
  if (count <= 0 || cards.length === 0) return null;
  return (
    <section className="needed-soon wrap" aria-labelledby="needed-soon-heading">
      <h2 id="needed-soon-heading">Needed soon</h2>
      <div className="needed-soon-grid">
        {cards.map((need) => (
          <NeededSoonCard need={need} now={now} key={need.id} />
        ))}
      </div>
      <p className="needed-soon-all">
        <Link href="/board">{seeAllOpeningsCopy(count)}</Link>
      </p>
    </section>
  );
}
