import Link from "next/link";
import { boardNeedTitle, formatNeedRange } from "@/lib/board-rules";
import type { PublicNeed } from "@/lib/board";
import { BOARD_STATE_NAMES, isBoardState } from "@/lib/counties";
import { formatLocation } from "@/lib/location";
import { withRedirect } from "@/lib/redirects";

/**
 * One open Need for a signed-out visitor. Server component only: it receives a PublicNeed, which has
 * the nine structured fields and nothing else (no id, no team or coach, no contact, no town).
 */
export function PublicNeedCard({ need }: { need: PublicNeed }) {
  const levels = need.skillLevels.map((level) => (level.startsWith("USSSA ") ? level : "USSSA " + level));
  const place = need.county
    ? formatLocation(need.county, need.state)
    : isBoardState(need.state)
      ? BOARD_STATE_NAMES[need.state]
      : need.state;
  return (
    <article className="section-card need-card">
      <h2 className="need-title">{boardNeedTitle(need)}</h2>
      <ul className="need-chips" aria-label="Level and location">
        {[...levels, place].map((chip) => (
          <li className="need-chip" key={chip}>
            {chip}
          </li>
        ))}
      </ul>
      <ul className="need-facts">
        <li>{need.playersNeeded === 1 ? "1 player needed" : need.playersNeeded + " players needed"}</li>
        <li>{formatNeedRange(need.startsOn, need.endsOn)}</li>
        {need.season ? <li>{need.season}</li> : null}
      </ul>
      {need.note ? <p className="need-note">{need.note}</p> : null}
      <p>
        <Link className="btn gold" href={withRedirect("/sign-in", "/board")}>
          Sign in to apply
        </Link>
      </p>
    </article>
  );
}
