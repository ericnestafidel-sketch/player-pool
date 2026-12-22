import { connection } from "next/server";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CoachNoteForm } from "@/components/coach-note-form";
import { PlayerCard } from "@/components/player-card";
import { SaveSearchForm } from "@/components/save-search-form";
import { ConsumePendingAlert } from "@/components/consume-pending-alert";
import {
  SearchAlertEmptyCard,
  SearchAlertList,
  SearchAlertWidenNotice,
} from "@/components/search-alert-card";
import { removeSavedSearch } from "@/app/(private)/coach/search/actions";
import {
  createCoachSearchAlert,
  listCoachSearchAlerts,
  logEmptyCoachSearch,
  neighboringAges,
  parsePendingSearchAlert,
  SEARCH_ALERT_COOKIE,
  matchingOpenNeedForSearch,
} from "@/lib/coach-search-alert";
import {
  filtersFromParams,
  filtersToQuery,
  formatWeekend,
  skillLevelLabel,
  upcomingWeekends,
  WEEKENDS_SHOWN,
} from "@/lib/player-rules";
import { coaches } from "@/db/schema";
import { getDb } from "@/db";
import { listSavedSearches, searchPlayers } from "@/lib/player-store";
import { formatPositionOption } from "@/lib/positions";
import { searchAgeOptions } from "@/lib/coach-options";
import { listSports, preferredSport } from "@/lib/sport";
import { PLAYER_STATUS_LABEL } from "@/lib/safety";
import { isLaunchState, launchStateNames, launchStates } from "@/lib/launch";
import { AdminNav } from "@/components/admin-nav";
import { CoachInviteCard } from "@/components/coach-invite-card";
import { loadInviteCard } from "@/lib/referral";
import { coachReferralsEnabled } from "@/lib/referral-rules";
import { recordFunnelEvent } from "@/lib/funnel-store";
import { getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Coach search",
  robots: { index: false, follow: false },
};

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Checking access…</main>}>
      <Search searchParams={searchParams} />
    </Suspense>
  );
}

async function Search({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const viewer = await getRequestViewer();
  if (!viewer) redirect("/sign-in");
  const preview = viewer.role === "admin";
  if (!preview && (viewer.role !== "coach" || viewer.coachStatus !== "approved")) {
    redirect(viewer.role === "coach" ? "/coach/pending" : "/access-denied");
  }
  if (!preview) {
    await recordFunnelEvent({ audience: "coach", event: "first_search", userId: viewer.userId });
  }
  const now = new Date();
  const [raw, sports] = await Promise.all([searchParams, listSports()]);
  const sport = preferredSport(sports);
  const filters = filtersFromParams(raw, sport, now);
  if (filters.state && !isLaunchState(filters.state)) filters.state = "";
  const widenRadius = raw.radius === "75" || raw.radius === "25" ? Number(raw.radius) : 0;
  const nearbyAge = raw.nearbyAge === "1" && Boolean(filters.ageGroup);
  const widenActive = Boolean(widenRadius || nearbyAge);
  const stateChoices = launchStates();
  const db = getDb();
  const pendingAlert = preview
    ? null
    : parsePendingSearchAlert((await cookies()).get(SEARCH_ALERT_COOKIE)?.value);
  if (!preview && pendingAlert) {
    await createCoachSearchAlert(viewer.userId, pendingAlert);
  }
  const searchOptions = {
    includeAdminTests: preview,
    ageGroups: nearbyAge ? neighboringAges(filters.ageGroup) : undefined,
    radiusMiles: widenRadius || undefined,
  };
  const [saved, results, originalResults, badgeRows, invite, alerts, matchingNeed] = await Promise.all([
    preview ? Promise.resolve([]) : listSavedSearches(viewer.userId, sport, now),
    searchPlayers(viewer.userId, filters, now, searchOptions),
    widenActive
      ? searchPlayers(viewer.userId, filters, now, { includeAdminTests: preview })
      : Promise.resolve(null),
    db
      ? db
          .select({
            foundingCoach: coaches.foundingCoach,
            foundingNumber: coaches.foundingNumber,
          })
          .from(coaches)
          .where(eq(coaches.userId, viewer.userId))
          .limit(1)
      : Promise.resolve([]),
    !preview && coachReferralsEnabled() ? loadInviteCard(viewer.userId) : Promise.resolve(null),
    preview ? Promise.resolve([]) : listCoachSearchAlerts(viewer.userId),
    preview ? Promise.resolve(null) : matchingOpenNeedForSearch(viewer.userId, filters, now),
  ]);
  const originalEmpty = (originalResults ?? results).hits.length === 0;
  if (!preview && originalEmpty) {
    await logEmptyCoachSearch(viewer.userId, filters);
  }
  const badge = badgeRows[0];
  const weekendOptions = upcomingWeekends(WEEKENDS_SHOWN, now);
  if (filters.weekend && !weekendOptions.includes(filters.weekend)) {
    weekendOptions.unshift(filters.weekend);
  }
  return (
    <main className="search">
      <aside>
        <p className="filter-heading">Filters</p>
        <form method="get" key={filtersToQuery(filters) || "all"}>
          {sport ? (
            <>
              <p className="meta">{sport.label}</p>
              <FilterSelect label="Age group" name="age" value={filters.ageGroup} options={searchAgeOptions(filters.ageGroup)} />
              <FilterSelect
                label="Position"
                name="position"
                value={filters.position}
                options={sport.positionLabels}
                formatOption={formatPositionOption}
              />
              <FilterSelect
                label={skillLevelLabel(sport)}
                name="level"
                value={filters.skillLevel}
                options={sport.levelLabels}
              />
              <p className="meta">Matches a player who lists this level as either of their two.</p>
            </>
          ) : (
            <p className="meta">Sport labels are not loaded yet.</p>
          )}
          <label htmlFor="state">State</label>
          <select id="state" name="state" defaultValue={filters.state}>
            <option value="">Any</option>
            {stateChoices.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <label htmlFor="county">County</label>
          <input
            id="county"
            name="county"
            defaultValue={filters.county}
            autoComplete="off"
            placeholder="Any county"
          />
          <p className="meta">Players are listed in {launchStateNames("or")}, by county and state only.</p>
          <label htmlFor="weekend">Available this weekend</label>
          <select id="weekend" name="weekend" defaultValue={filters.weekend}>
            <option value="">Any</option>
            {weekendOptions.map((iso) => (
              <option key={iso} value={iso}>
                {formatWeekend(iso)}
              </option>
            ))}
          </select>
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={filters.status}>
            <option value="">Any</option>
            <option value="full">{PLAYER_STATUS_LABEL.full}</option>
            <option value="pickup">{PLAYER_STATUS_LABEL.pickup}</option>
            <option value="not">{PLAYER_STATUS_LABEL.not}</option>
          </select>
          <div className="filter-actions">
            <button className="btn navy" type="submit">
              Search
            </button>
            <Link className="btn btn-outline" href="/coach/search">
              Clear
            </Link>
          </div>
        </form>
      </aside>
      <section>
        {preview ? (
          <>
            <AdminNav />
            <p className="hint">
              Admin preview. You are still an admin. Admin test players are marked and hidden from
              real coaches. Notes and saved searches stay off in this view.
            </p>
          </>
        ) : null}
        {badge?.foundingCoach ? (
          <p className="status-badge badge-founding">
            Founding Coach{badge.foundingNumber ? ` #${badge.foundingNumber}` : ""}
          </p>
        ) : null}
        {invite ? <CoachInviteCard {...invite} /> : null}
        <h1>Coach search</h1>
        <p className="lead">
          Players are listed as Player #NNN, with state and county. Parent and coach email and phone
          are not on this page.
        </p>
        {preview ? null : (
          <>
            <ConsumePendingAlert pending={Boolean(pendingAlert)} />
            <SaveSearchForm filters={filters} />
            <SearchAlertList alerts={alerts} />
            <div className="saved-list">
              {saved.length === 0 ? (
                <p className="saved-empty">No saved searches yet.</p>
              ) : (
                saved.map((item) => (
                  <span className="saved-chip" key={item.id}>
                    <Link href={item.href}>{item.name}</Link>
                    <form action={removeSavedSearch}>
                      <input type="hidden" name="searchId" value={item.id} />
                      <button className="x" type="submit" aria-label={`Delete saved search ${item.name}`}>
                        ×
                      </button>
                    </form>
                  </span>
                ))
              )}
            </div>
          </>
        )}
        <p className="count">
          {results.truncated
            ? `Showing the first ${results.hits.length}. Narrow the filters to see fewer.`
            : `${results.hits.length} player${results.hits.length === 1 ? "" : "s"}`}
        </p>
        {preview ? null : originalEmpty && results.hits.length === 0 ? (
          <SearchAlertEmptyCard filters={filters} matchingNeed={matchingNeed} />
        ) : null}
        {preview ? null : originalEmpty && results.hits.length > 0 ? (
          <SearchAlertWidenNotice filters={filters} />
        ) : null}
        {results.hits.length === 0 ? (
          <div className="hint">
            No players match. Paused and deleted profiles stay hidden.
          </div>
        ) : (
          <div className="grid">
            {results.hits.map((hit) => (
              <div key={hit.player.id}>
                <PlayerCard
                  player={hit.player}
                  href={`/players/${hit.player.id}`}
                  highlightFresh={hit.highlightFresh}
                  weekends={hit.weekends}
                />
                <p className="card-more">
                  <Link href={`/players/${hit.player.id}`} prefetch={false}>
                    Open profile
                  </Link>
                </p>
                {preview ? null : <CoachNoteForm playerId={hit.player.id} note={hit.note ?? ""} />}
              </div>
            ))}
          </div>
        )}
        <p>
          <Link href="/board">Coach Needs Board</Link>
          {preview ? null : (
            <>
              {" · "}
              <Link href="/coach/profile">Your team card</Link>
            </>
          )}
        </p>
      </section>
    </main>
  );
}

function FilterSelect({
  label,
  name,
  value,
  options,
  formatOption = (option) => option,
}: {
  label: string;
  name: string;
  value: string;
  options: string[];
  formatOption?: (option: string) => string;
}) {
  return (
    <>
      <label htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={value}>
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {formatOption(option)}
          </option>
        ))}
      </select>
    </>
  );
}
