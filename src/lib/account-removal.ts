import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  boardPosts,
  boardReports,
  coachReferences,
  coaches,
  contactRequests,
  parents,
  players,
  profileViews,
  funnelLinks,
  referralCredits,
  reports,
  signupDrafts,
  subscriptions,
  threadReports,
  users,
} from "@/db/schema";
import { getDb, type Database } from "@/db";
import { deletedAccountEmail } from "@/lib/retention";

export type AccountRole = "parent" | "coach" | "admin";

export type ClerkRemovalResult = "removed" | "anonymized" | "absent" | "no-db";

export type PlayerRemovalResult =
  | { ok: true; parent: "kept" | "removed" | "anonymized" }
  | { ok: false; reason: "missing" | "no-db" };

/**
 * The rows a Clerk `user.deleted` event or an admin player delete needs to touch.
 * Postgres implements this inside one transaction. Tests use an in-memory store.
 */
export type RemovalStore = {
  getUser(id: string): Promise<{ id: string; role: AccountRole } | null>;
  hasParent(userId: string): Promise<boolean>;
  hasCoach(userId: string): Promise<boolean>;
  playerParent(playerId: string): Promise<{ parentId: string; role: AccountRole } | null>;
  countPlayers(parentId: string): Promise<number>;
  /** True when a safety report must keep the account row (reports are kept 5 years). */
  safetyHold(userId: string): Promise<boolean>;
  deletePlayer(playerId: string): Promise<boolean>;
  deletePlayersForParent(parentId: string): Promise<void>;
  deleteStraySubscriptions(parentId: string): Promise<void>;
  anonymizeParent(userId: string): Promise<void>;
  /** Deletes the parent row and, when the role is parent, the user row. */
  deleteParentUser(userId: string): Promise<void>;
  anonymizeUser(userId: string): Promise<void>;
  anonymizeCoach(userId: string): Promise<void>;
  /** Deletes coach-owned rows that do not cascade, then the user (coach and parent cascade). */
  deleteCoachAccount(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;
};

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Clerk `user.deleted`: remove the matching parent, coach, and player rows.
 * Already gone is success (`absent`) so a repeat delivery is safe.
 * A safety report keeps an anonymized account row instead of breaking that foreign key.
 */
export async function removeClerkUser(
  store: RemovalStore,
  userId: string,
): Promise<Exclude<ClerkRemovalResult, "no-db">> {
  const user = await store.getUser(userId);
  if (!user) return "absent";
  const [parent, coach] = await Promise.all([store.hasParent(userId), store.hasCoach(userId)]);
  if (parent) {
    await store.deletePlayersForParent(userId);
    await store.deleteStraySubscriptions(userId);
  }
  if (await store.safetyHold(userId)) {
    if (parent) await store.anonymizeParent(userId);
    else await store.anonymizeUser(userId);
    if (coach) await store.anonymizeCoach(userId);
    return "anonymized";
  }
  if (coach) {
    await store.deleteCoachAccount(userId);
    return "removed";
  }
  if (parent) {
    await store.deleteParentUser(userId);
    if (user.role !== "parent" && (await store.getUser(userId))) {
      await store.deleteUser(userId);
    }
    return "removed";
  }
  await store.deleteUser(userId);
  return "removed";
}

/**
 * Admin delete of one player. Dependent player rows cascade in Postgres.
 * A parent with no profiles left is removed, unless a safety report must be kept
 * (then the account is anonymized). An admin account that owns a test player is left in place.
 */
export async function removePlayerAsAdmin(
  store: RemovalStore,
  playerId: string,
): Promise<Exclude<PlayerRemovalResult, { ok: false; reason: "no-db" }>> {
  const player = await store.playerParent(playerId);
  if (!player) return { ok: false, reason: "missing" };
  const deleted = await store.deletePlayer(playerId);
  if (!deleted) return { ok: false, reason: "missing" };
  if ((await store.countPlayers(player.parentId)) > 0) return { ok: true, parent: "kept" };
  if (player.role !== "parent") return { ok: true, parent: "kept" };
  if (await store.safetyHold(player.parentId)) {
    await store.anonymizeParent(player.parentId);
    return { ok: true, parent: "anonymized" };
  }
  await store.deleteParentUser(player.parentId);
  return { ok: true, parent: "removed" };
}

async function nullRedeemedPlayers(tx: Tx, playerIds: string[]): Promise<void> {
  if (playerIds.length === 0) return;
  await tx
    .update(referralCredits)
    .set({ redeemedPlayerId: null })
    .where(inArray(referralCredits.redeemedPlayerId, playerIds));
}

function postgresStore(tx: Tx): RemovalStore {
  return {
    async getUser(id) {
      const [row] = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      return row ?? null;
    },
    async hasParent(userId) {
      const [row] = await tx
        .select({ userId: parents.userId })
        .from(parents)
        .where(eq(parents.userId, userId))
        .limit(1);
      return Boolean(row);
    },
    async hasCoach(userId) {
      const [row] = await tx
        .select({ userId: coaches.userId })
        .from(coaches)
        .where(eq(coaches.userId, userId))
        .limit(1);
      return Boolean(row);
    },
    async playerParent(playerId) {
      const [row] = await tx
        .select({ parentId: players.parentId, role: users.role })
        .from(players)
        .innerJoin(users, eq(users.id, players.parentId))
        .where(eq(players.id, playerId))
        .limit(1);
      return row ?? null;
    },
    async countPlayers(parentId) {
      const [row] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(players)
        .where(eq(players.parentId, parentId));
      return Number(row?.total ?? 0);
    },
    async safetyHold(userId) {
      const [report] = await tx
        .select({ id: reports.id })
        .from(reports)
        .where(or(eq(reports.reporterParentId, userId), eq(reports.coachId, userId)))
        .limit(1);
      if (report) return true;
      const [filedThread] = await tx
        .select({ id: threadReports.id })
        .from(threadReports)
        .where(eq(threadReports.reporterId, userId))
        .limit(1);
      if (filedThread) return true;
      const [filedBoard] = await tx
        .select({ id: boardReports.id })
        .from(boardReports)
        .where(eq(boardReports.reporterId, userId))
        .limit(1);
      if (filedBoard) return true;
      const [threadOnCoach] = await tx
        .select({ id: threadReports.id })
        .from(threadReports)
        .innerJoin(contactRequests, eq(contactRequests.id, threadReports.requestId))
        .where(eq(contactRequests.coachId, userId))
        .limit(1);
      if (threadOnCoach) return true;
      const [boardOnCoach] = await tx
        .select({ id: boardReports.id })
        .from(boardReports)
        .innerJoin(boardPosts, eq(boardPosts.id, boardReports.postId))
        .where(eq(boardPosts.coachId, userId))
        .limit(1);
      return Boolean(boardOnCoach);
    },
    async deletePlayer(playerId) {
      await nullRedeemedPlayers(tx, [playerId]);
      const rows = await tx.delete(players).where(eq(players.id, playerId)).returning({ id: players.id });
      return rows.length > 0;
    },
    async deletePlayersForParent(parentId) {
      const owned = await tx
        .select({ id: players.id })
        .from(players)
        .where(eq(players.parentId, parentId));
      await nullRedeemedPlayers(tx, owned.map((row) => row.id));
      await tx.delete(players).where(eq(players.parentId, parentId));
    },
    async deleteStraySubscriptions(parentId) {
      await tx.delete(subscriptions).where(eq(subscriptions.parentId, parentId));
    },
    async anonymizeParent(userId) {
      await tx.delete(funnelLinks).where(eq(funnelLinks.userId, userId));
      await tx.delete(signupDrafts).where(eq(signupDrafts.userId, userId));
      await tx
        .update(users)
        .set({ email: deletedAccountEmail(userId), phone: null })
        .where(eq(users.id, userId));
      await tx
        .update(parents)
        .set({ displayName: "Deleted account", heardAbout: null, signupSource: null })
        .where(eq(parents.userId, userId));
    },
    async deleteParentUser(userId) {
      await tx.delete(subscriptions).where(eq(subscriptions.parentId, userId));
      await tx.delete(parents).where(eq(parents.userId, userId));
      await tx.delete(users).where(and(eq(users.id, userId), eq(users.role, "parent")));
    },
    async anonymizeUser(userId) {
      await tx.delete(funnelLinks).where(eq(funnelLinks.userId, userId));
      await tx.delete(signupDrafts).where(eq(signupDrafts.userId, userId));
      await tx
        .update(users)
        .set({ email: deletedAccountEmail(userId), phone: null })
        .where(eq(users.id, userId));
    },
    async anonymizeCoach(userId) {
      await tx.delete(funnelLinks).where(eq(funnelLinks.userId, userId));
      await tx.delete(signupDrafts).where(eq(signupDrafts.userId, userId));
      await tx.delete(coachReferences).where(eq(coachReferences.coachId, userId));
      await tx
        .update(users)
        .set({ email: deletedAccountEmail(userId), phone: null })
        .where(eq(users.id, userId));
      const [coach] = await tx
        .select({ status: coaches.status })
        .from(coaches)
        .where(eq(coaches.userId, userId))
        .limit(1);
      const suspend = coach?.status === "approved" || coach?.status === "pending";
      await tx
        .update(coaches)
        .set({
          fullName: "Deleted account",
          verifyUrl: null,
          proofPlatform: null,
          proofTeamId: null,
          verifyByEmail: false,
          useNote: "Removed",
          infoRequestNote: null,
          callRequested: false,
          statusReason: "Account closed",
          foundingCoach: false,
          foundingNumber: null,
          ...(suspend ? { status: "suspended" as const } : {}),
        })
        .where(eq(coaches.userId, userId));
    },
    async deleteCoachAccount(userId) {
      await tx.delete(profileViews).where(eq(profileViews.coachId, userId));
      await tx.delete(contactRequests).where(eq(contactRequests.coachId, userId));
      await tx.delete(subscriptions).where(eq(subscriptions.parentId, userId));
      await tx.delete(users).where(eq(users.id, userId));
    },
    async deleteUser(userId) {
      await tx.delete(users).where(eq(users.id, userId));
    },
  };
}

async function inTransaction<T>(run: (store: RemovalStore) => Promise<T>): Promise<T | "no-db"> {
  const db = getDb();
  if (!db) return "no-db";
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(48304)`);
    return run(postgresStore(tx));
  });
}

export async function removeRecordsForDeletedClerkUser(userId: string): Promise<ClerkRemovalResult> {
  const result = await inTransaction((store) => removeClerkUser(store, userId));
  return result;
}

export async function deletePlayerByAdmin(playerId: string): Promise<PlayerRemovalResult> {
  const result = await inTransaction((store) => removePlayerAsAdmin(store, playerId));
  if (result === "no-db") return { ok: false, reason: "no-db" };
  return result;
}
