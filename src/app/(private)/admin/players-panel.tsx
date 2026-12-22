import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AdminNav } from "@/components/admin-nav";
import { deleteAdminPlayer } from "./actions";
import { players, users } from "@/db/schema";
import { getDb } from "@/db";
import { formatLocation } from "@/lib/location";
import { isPlayerId } from "@/lib/player-access";
import { formatPlayerLabel, PLAYER_STATUS_LABEL } from "@/lib/safety";

function formatWhen(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Indiana/Indianapolis",
  }).format(value);
}

export function AdminQueueTabs({
  tab,
  counts,
}: {
  tab: "pending" | "approved" | "suspended" | "players";
  counts?: { pending: number; approved: number; suspended: number };
}) {
  return (
    <div className="admin-tabs">
      <Link className={tab === "pending" ? "on" : ""} href="/admin?tab=pending">
        Pending{counts ? ` (${counts.pending})` : ""}
      </Link>
      <Link className={tab === "approved" ? "on" : ""} href="/admin?tab=approved">
        Approved{counts ? ` (${counts.approved})` : ""}
      </Link>
      <Link className={tab === "suspended" ? "on" : ""} href="/admin?tab=suspended">
        Suspended / Denied{counts ? ` (${counts.suspended})` : ""}
      </Link>
      <Link className={tab === "players" ? "on" : ""} href="/admin?tab=players">
        Players
      </Link>
    </div>
  );
}

function noticeText(notice: string | undefined): string | null {
  if (notice === "player-deleted") return "Player deleted.";
  if (notice === "player-missing") return "That player is already gone.";
  if (notice === "player-no-db") return "Database is not configured.";
  return null;
}

export async function PlayersAdmin({
  notice,
  confirm,
}: {
  notice?: string;
  confirm?: string;
}) {
  const message = noticeText(notice);
  const db = getDb();
  if (!db) {
    return (
      <main className="admin">
        <AdminNav />
        <h1>Players</h1>
        <p>Connect Neon (`DATABASE_URL`) before players can load.</p>
      </main>
    );
  }

  const rows = await db
    .select({
      id: players.id,
      publicNumber: players.publicNumber,
      email: users.email,
      role: users.role,
      state: players.state,
      county: players.county,
      birthYear: players.birthYear,
      ageGroup: players.ageGroup,
      status: players.status,
      paused: players.paused,
      adminTest: players.adminTest,
      deletedAt: players.deletedAt,
      createdAt: players.createdAt,
    })
    .from(players)
    .innerJoin(users, eq(users.id, players.parentId))
    .orderBy(desc(players.createdAt));

  const confirmId = confirm && isPlayerId(confirm) ? confirm : "";
  const confirming = rows.find((row) => row.id === confirmId) ?? null;

  return (
    <main className="admin">
      <AdminNav />
      <h1>Players</h1>
      <AdminQueueTabs tab="players" />
      {message ? <p className="meta">{message}</p> : null}
      <p className="meta">
        Player number, the parent&apos;s email, county and state, age group and birth year, status, and
        when the profile was created. Town and graduation year are not stored. Delete removes the profile
        and its messages, views, and listing records. If that was the parent&apos;s only profile, the parent
        account in our database is removed too, unless a safety report must be kept. An admin account is
        not removed. The sign-in is not deleted.
      </p>
      {confirming ? (
        <form className="reports" action={deleteAdminPlayer}>
          <h3>Delete {formatPlayerLabel(confirming.publicNumber)}?</h3>
          <p>
            This permanently removes the profile for {confirming.email} and the records that belong to it
            (messages, views, and the listing).{" "}
            {confirming.role === "admin"
              ? "The admin account stays."
              : rows.some((row) => row.id !== confirming.id && row.email === confirming.email)
                ? "Other profiles on this parent account stay."
                : "This is the only profile on that parent account, so the parent account in our database is removed too, unless a safety report must be kept."}{" "}
            The sign-in stays.
          </p>
          <input type="hidden" name="playerId" value={confirming.id} />
          <input type="hidden" name="confirm" value="yes" />
          <div className="coach-actions">
            <button className="btn-deny" type="submit">
              Delete this player
            </button>
            <Link href="/admin?tab=players">Cancel</Link>
          </div>
        </form>
      ) : confirmId ? (
        <p className="meta">That player is already gone.</p>
      ) : null}
      {rows.length === 0 ? <p className="meta">No player profiles yet.</p> : null}
      {rows.length > 0 ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Parent email</th>
                <th scope="col">County</th>
                <th scope="col">Age</th>
                <th scope="col">Status</th>
                <th scope="col">Created</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const label = formatPlayerLabel(row.publicNumber);
                return (
                  <tr key={row.id}>
                    <td>
                      {label}
                      <span className="player-id">{row.id}</span>
                    </td>
                    <td>
                      {row.email}
                      {row.adminTest || row.role === "admin" ? (
                        <span className="status-badge badge-test">Test</span>
                      ) : null}
                    </td>
                    <td>{formatLocation(row.county, row.state)}</td>
                    <td>
                      {row.ageGroup}
                      {row.birthYear ? ` · born ${row.birthYear}` : ""}
                    </td>
                    <td>
                      {PLAYER_STATUS_LABEL[row.status]}
                      {row.paused ? " · paused" : ""}
                      {row.deletedAt ? " · pending purge" : ""}
                    </td>
                    <td>{formatWhen(row.createdAt)}</td>
                    <td>
                      <Link
                        className="btn-deny"
                        href={"/admin?tab=players&confirm=" + encodeURIComponent(row.id)}
                        aria-label={"Delete " + label}
                      >
                        Delete
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </main>
  );
}
