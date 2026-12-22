import {
  emptySearchHeadline,
  SEARCH_ALERT_RADII,
  searchAlertFromFilters,
  searchAlertLabel,
} from "@/lib/coach-search-alert";
import { filtersToQuery, type SearchFilters } from "@/lib/player-rules";
import { neighboringAges } from "@/lib/coach-search-alert";
import {
  pauseSearchAlert,
  removeSearchAlert,
  resumeSearchAlert,
  saveSearchAlert,
} from "@/app/(private)/coach/search/actions";
import type { SearchAlertRow } from "@/lib/coach-search-alert";
import Link from "next/link";

export function SearchAlertEmptyCard({
  filters,
  matchingNeed,
}: {
  filters: SearchFilters;
  matchingNeed: { ageGroup: string; county: string } | null;
}) {
  const alert = searchAlertFromFilters(filters, 45);
  const nearby = neighboringAges(filters.ageGroup);
  const widenAgeQuery = (() => {
    const params = new URLSearchParams(filtersToQuery(filters).replace(/^\?/, ""));
    params.set("nearbyAge", "1");
    return `/coach/search?${params.toString()}`;
  })();
  const widenRadiusQuery = (() => {
    const params = new URLSearchParams(filtersToQuery(filters).replace(/^\?/, ""));
    params.set("radius", "75");
    return `/coach/search?${params.toString()}`;
  })();
  const anyPositionQuery = (() => {
    const next = { ...filters, position: "" };
    return `/coach/search${filtersToQuery(next)}`;
  })();
  return (
    <section className="section-card search-alert-card">
      <h2>{emptySearchHeadline(filters)}</h2>
      <p className="meta">We&apos;ll email you when a matching player lists. No promise of a match or a timeline.</p>
      <p className="meta">{searchAlertLabel(alert)}</p>
      <form action={saveSearchAlert}>
        <input type="hidden" name="age" value={filters.ageGroup} />
        <input type="hidden" name="position" value={filters.position} />
        <input type="hidden" name="level" value={filters.skillLevel} />
        <input type="hidden" name="state" value={filters.state} />
        <input type="hidden" name="county" value={filters.county} />
        <input type="hidden" name="weekend" value={filters.weekend} />
        <input type="hidden" name="status" value={filters.status} />
        <label htmlFor="alert-radius">Watch radius</label>
        <select id="alert-radius" name="radius" defaultValue="45">
          {SEARCH_ALERT_RADII.map((miles) => (
            <option key={miles} value={miles}>
              {miles} miles
            </option>
          ))}
        </select>
        <button className="btn navy" type="submit">
          Alert me when a matching player signs up
        </button>
      </form>
      <p className="meta">Widen this search:</p>
      <p className="search-alert-chips">
        {filters.county ? (
          <Link className="saved-chip" href={widenRadiusQuery}>
            Within 75 miles
          </Link>
        ) : null}
        {nearby.length > 1 ? (
          <Link className="saved-chip" href={widenAgeQuery}>
            Include neighboring ages
          </Link>
        ) : null}
        {filters.position ? (
          <Link className="saved-chip" href={anyPositionQuery}>
            Any position
          </Link>
        ) : null}
      </p>
      {matchingNeed ? (
        <p className="meta">
          Your {matchingNeed.ageGroup} {matchingNeed.county} Co. spot is live on the board.
        </p>
      ) : (
        <p>
          Or post your opening on the board. Parents see Needs and come to you.{" "}
          <Link href="/board/new">Post a Need</Link>
        </p>
      )}
    </section>
  );
}

export function SearchAlertWidenNotice({ filters }: { filters: SearchFilters }) {
  return (
    <section className="section-card search-alert-card">
      <p className="meta">
        These results use a wider search. You can still save an alert for the original search.
      </p>
      <form action={saveSearchAlert}>
        <input type="hidden" name="age" value={filters.ageGroup} />
        <input type="hidden" name="position" value={filters.position} />
        <input type="hidden" name="level" value={filters.skillLevel} />
        <input type="hidden" name="state" value={filters.state} />
        <input type="hidden" name="county" value={filters.county} />
        <input type="hidden" name="weekend" value={filters.weekend} />
        <input type="hidden" name="status" value={filters.status} />
        <input type="hidden" name="radius" value="45" />
        <button className="btn navy" type="submit">
          Alert me when a matching player signs up
        </button>
      </form>
    </section>
  );
}

function formatWhen(value: Date | null): string {
  if (!value) return "not yet";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Indiana/Indianapolis",
  }).format(value);
}

export function SearchAlertList({ alerts }: { alerts: SearchAlertRow[] }) {
  return (
    <section className="section-card">
      <h2>Search alerts</h2>
      <p className="meta">
        {alerts.length} saved alert{alerts.length === 1 ? "" : "s"}. Pause or delete one to stop those emails.
      </p>
      {alerts.length === 0 ? <p className="saved-empty">No search alerts yet.</p> : null}
      {alerts.map((alert) => (
        <div className="search-alert-row" key={alert.id}>
          <p className="meta">
            {searchAlertLabel(alert)}
            {alert.paused ? " · paused" : ""}
            {" · "}
            last notified {formatWhen(alert.lastNotifiedAt)}
            {alert.notifyCount > 0 ? ` · ${alert.notifyCount} email${alert.notifyCount === 1 ? "" : "s"}` : ""}
          </p>
          <div className="coach-actions">
            {alert.paused ? (
              <form action={resumeSearchAlert}>
                <input type="hidden" name="alertId" value={alert.id} />
                <button className="btn-info" type="submit">
                  Resume
                </button>
              </form>
            ) : (
              <form action={pauseSearchAlert}>
                <input type="hidden" name="alertId" value={alert.id} />
                <button className="btn-info" type="submit">
                  Pause
                </button>
              </form>
            )}
            <form action={removeSearchAlert}>
              <input type="hidden" name="alertId" value={alert.id} />
              <button className="btn-suspend" type="submit">
                Delete
              </button>
            </form>
          </div>
        </div>
      ))}
    </section>
  );
}
