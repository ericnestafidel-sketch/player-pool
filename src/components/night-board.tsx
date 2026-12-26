import type { ReactNode } from "react";
import Link from "next/link";
import { countyDensityStrip, type CountyDensityNeed } from "@/lib/county-density";

export const NIGHT_TRUST = ["Hand-approved coaches", "Listed by number", "Messages stay in-app"] as const;

/** The same trust row the night-game board shows under its live count. */
export function NightTrustRow() {
  return (
    <ul className="c-trust">
      {NIGHT_TRUST.map((item) => (
        <li key={item}>✓ {item}</li>
      ))}
    </ul>
  );
}

/** Live count on the night-game board. One need stays singular; zero and every other count are plural. */
export function openNeedsNowLabel(total: number): string {
  const count = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  return count === 1 ? "1 open need right now" : count + " open needs right now";
}

/**
 * Navy night-game frame for /board. Cards, filters, and the filled section are children so the
 * signed-out and signed-in boards share one headline, count, and trust row.
 */
export function NightBoard({
  openCount,
  canPost,
  openNeeds,
  children,
  footer,
}: {
  openCount: number;
  canPost: boolean;
  /** Same open Needs used for the live count. County and state only. */
  openNeeds?: readonly CountyDensityNeed[];
  children: ReactNode;
  footer?: ReactNode;
}) {
  const density = openNeeds ? countyDensityStrip(openNeeds) : null;
  return (
    <main className="night-board">
      <div className="c-wrap">
        <div className="night-head">
          <h1>
            Who needs a player <span>right now?</span>
          </h1>
          {canPost ? (
            <Link className="night-post" href="/board/new">
              Post a need
            </Link>
          ) : null}
        </div>
        <p className="c-sub">
          Open roster spots from hand-approved travel coaches in Indiana, Illinois, and Ohio. No names, no
          towns — county and state only, until a parent applies.
        </p>
        <p className="a-count" role="status">
          {openNeedsNowLabel(openCount)}
        </p>
        {density ? (
          <p className="county-density">
            {density.split(" · ").map((entry, index) => (
              <span key={entry}>
                {index > 0 ? " · " : null}
                <span className="county-density-item">{entry}</span>
              </span>
            ))}
          </p>
        ) : null}
        {children}
        <NightTrustRow />
      </div>
      {footer ? <div className="night-follow">{footer}</div> : null}
    </main>
  );
}
