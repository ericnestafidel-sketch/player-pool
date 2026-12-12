import type { ReactNode } from "react";
import Link from "next/link";

export const NIGHT_TRUST = ["Hand-approved coaches", "Anonymous Player #s", "Messages stay in-app"] as const;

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
  children,
  footer,
}: {
  openCount: number;
  canPost: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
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
        {children}
        <NightTrustRow />
      </div>
      {footer ? <div className="night-follow">{footer}</div> : null}
    </main>
  );
}
