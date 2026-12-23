import { connection } from "next/server";
import Link from "next/link";
import { countOpenNeeds, listOpenNeedHighlights } from "@/lib/board";
import {
  neededSoonDateLabel,
  neededSoonPositionLabel,
  seeAllOpeningsCopy,
  selectNeededSoon,
} from "@/lib/need-highlights";
import { needPlaceLabel } from "@/components/night-need-card";

/** Compact homepage strip under the hero. Hidden when there are no open public Needs. */
export async function NeededSoon() {
  await connection();
  const [count, needs] = await Promise.all([countOpenNeeds(), listOpenNeedHighlights()]);
  const cards = selectNeededSoon(needs);
  if (count <= 0 || cards.length === 0) return null;
  return (
    <section className="needed-soon wrap" aria-labelledby="needed-soon-heading">
      <h2 id="needed-soon-heading">Needed soon</h2>
      <div className="needed-soon-grid">
        {cards.map((need) => {
          const position = neededSoonPositionLabel(need.positions);
          const date = neededSoonDateLabel(need);
          return (
            <Link className="needed-soon-card" href={`/board/${need.id}`} key={need.id}>
              <p className="needed-soon-age">
                {need.ageGroup}
                {need.fillIn ? <span className="needed-soon-badge">Fill-in</span> : null}
              </p>
              <p className="needed-soon-place">{needPlaceLabel(need.county, need.state)}</p>
              <p className="needed-soon-meta">
                {need.playersNeeded === 1 ? "1 player needed" : `${need.playersNeeded} players needed`}
                {position ? ` · ${position}` : ""}
              </p>
              {date ? <p className="needed-soon-date">{date}</p> : null}
            </Link>
          );
        })}
      </div>
      <p className="needed-soon-all">
        <Link href="/board">{seeAllOpeningsCopy(count)}</Link>
      </p>
    </section>
  );
}
