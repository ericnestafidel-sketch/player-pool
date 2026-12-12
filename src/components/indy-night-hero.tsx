import type { ReactNode } from "react";
import Link from "next/link";
import { NightTrustRow } from "@/components/night-board";
import { indyOpenCountLabel } from "@/lib/indy-12u";

/**
 * Night-game hero for /indianapolis-12u. `openCount` is the real Indianapolis 12U total.
 * This component does not invent a Need or a count.
 */
export function IndyNightHero({ openCount, children }: { openCount: number; children?: ReactNode }) {
  return (
    <div className="night-board indy-night">
      <div className="c-wrap">
        <h1>
          Indianapolis 12U Baseball: Find a Sub, <span>Fill an Open Spot</span>
        </h1>
        <p className="c-sub">
          Every 12U coach in the Indianapolis area knows the scramble: two kids are out, the doubleheader
          starts at noon, and you&apos;re texting everyone you know to find one more player. And plenty of 12U
          players want to play a few tournaments without signing up for a full travel season. Player Pool
          connects the two. Coaches post open spots free. Parents list their player as an anonymous Player
          # — no name, no town, no phone number shared.
        </p>
        <p className="a-count" role="status">
          {indyOpenCountLabel(openCount)}
        </p>
        <p className="cta-row">
          <Link className="btn indy-night-cta" href="/board?state=IN">
            See open spots in Indiana
          </Link>
        </p>
        <NightTrustRow />
        {children}
      </div>
    </div>
  );
}
