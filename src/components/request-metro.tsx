import { connection } from "next/server";
import { UtmHiddenFields } from "@/components/utm-hidden-fields";
import { MetroHashScroll } from "@/components/metro-hash-scroll";
import { MetroReturnPath } from "@/components/metro-return-path";
import { MetroQueryStatus } from "@/components/metro-query-status";
import { MetroStatusMessages } from "@/components/metro-status";
import { submitMetroRequest } from "@/app/request-metro-actions";
import { FunnelBeacon } from "@/components/funnel-beacon";
import {
  METRO_BLOCK_LABEL,
  METRO_CONFIRMATION_NEXT,
  METRO_INTRO,
  METRO_REQUEST_ANCHOR,
  METRO_THRESHOLD_COPY,
  metroFormStatus,
  publicMetroCountsHavePii,
  type MetroFormStatus,
  type PublicMetroCount,
} from "@/lib/metro-request";
import { loadPublicMetroCounts } from "@/lib/metro-request-store";

export { metroFormStatus, type MetroFormStatus };

function countLabel(count: number, noun: "coach" | "parent"): string {
  if (noun === "coach") return `${count} coach${count === 1 ? "" : "es"}`;
  return `${count} parent${count === 1 ? "" : "s"}`;
}

export function RequestMetroPanel({
  counts,
  status,
  compact = false,
  headingId = "request-metro-heading",
  anchor = true,
  statusFromQuery = false,
}: {
  counts: readonly PublicMetroCount[];
  status: MetroFormStatus;
  compact?: boolean;
  headingId?: string;
  anchor?: boolean;
  statusFromQuery?: boolean;
}) {
  const safeCounts = publicMetroCountsHavePii(counts) ? [] : counts;
  return (
    <section
      className={compact ? "request-metro request-metro-compact" : "request-metro"}
      id={anchor ? METRO_REQUEST_ANCHOR : undefined}
      aria-labelledby={headingId}
    >
      {anchor ? <MetroHashScroll /> : null}
      <FunnelBeacon audience="coach" event="request_metro_view" />
      <h2 id={headingId}>{METRO_BLOCK_LABEL}</h2>
      <p>{METRO_INTRO}</p>
      <p className="meta">{METRO_THRESHOLD_COPY}</p>
      <p className="meta">{METRO_CONFIRMATION_NEXT}</p>
      {statusFromQuery ? <MetroQueryStatus /> : <MetroStatusMessages status={status} />}
      {safeCounts.length > 0 ? (
        <div className="request-metro-counts">
          <h3>Top metro requests</h3>
          <ul>
            {safeCounts.map((row) => (
              <li key={row.metro}>
                <strong>{row.metro}</strong>
                {" · "}
                {countLabel(row.coaches, "coach")}
                {" · "}
                {countLabel(row.parents, "parent")}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="meta">No metro requests yet. Counts will show here as they come in.</p>
      )}
      <form action={submitMetroRequest} className="request-metro-form">
        <div
          aria-hidden="true"
          style={{ position: "absolute", left: "-10000px", width: "1px", height: "1px", overflow: "hidden" }}
        >
          <label htmlFor={`${headingId}-website`}>Leave this field empty</label>
          <input id={`${headingId}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <MetroReturnPath />
        <UtmHiddenFields />
        <label htmlFor={`${headingId}-email`}>Email</label>
        <input
          id={`${headingId}-email`}
          name="email"
          type="email"
          required
          maxLength={120}
          autoComplete="email"
        />
        <label htmlFor={`${headingId}-metro`}>Metro (city and state)</label>
        <input
          id={`${headingId}-metro`}
          name="metro"
          required
          maxLength={80}
          placeholder="Nashville, TN"
          autoComplete="address-level2"
        />
        <fieldset>
          <legend>I am a</legend>
          <label className="request-metro-role">
            <input type="radio" name="role" value="coach" required />
            Coach
          </label>
          <label className="request-metro-role">
            <input type="radio" name="role" value="parent" required />
            Parent
          </label>
        </fieldset>
        <button className="btn gold" type="submit">
          Request your metro
        </button>
      </form>
    </section>
  );
}

export async function RequestMetroSection({
  status,
  compact = false,
  headingId,
  anchor = true,
  statusFromQuery = false,
}: {
  status?: MetroFormStatus;
  compact?: boolean;
  headingId?: string;
  anchor?: boolean;
  statusFromQuery?: boolean;
}) {
  await connection();
  const counts = await loadPublicMetroCounts();
  return (
    <RequestMetroPanel
      counts={counts}
      status={status ?? null}
      compact={compact}
      headingId={headingId}
      anchor={anchor}
      statusFromQuery={statusFromQuery}
    />
  );
}
