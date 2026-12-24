import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  removeClerkUser,
  removePlayerAsAdmin,
  type AccountRole,
  type RemovalStore,
} from "@/lib/account-removal";
import { deletedAccountEmail } from "@/lib/retention";

const privacy = readFileSync(path.join(process.cwd(), "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(process.cwd(), "src/content/legal/terms.md"), "utf8");

type UserRow = { id: string; role: AccountRole; email: string; phone: string | null };
type ParentRow = { userId: string; displayName: string };
type CoachRow = {
  userId: string;
  fullName: string;
  status: "pending" | "approved" | "denied" | "suspended";
  foundingCoach?: boolean;
  foundingNumber?: number | null;
};
type PlayerRow = { id: string; parentId: string };

class MemoryStore implements RemovalStore {
  users = new Map<string, UserRow>();
  parents = new Map<string, ParentRow>();
  coaches = new Map<string, CoachRow>();
  players = new Map<string, PlayerRow>();
  subscriptions = new Set<string>();
  /** Coach ids that still have profile views. */
  views = new Set<string>();
  /** Coach ids that still have contact requests. */
  requests = new Set<string>();
  safety = new Set<string>();

  async getUser(id: string) {
    const row = this.users.get(id);
    return row ? { id: row.id, role: row.role } : null;
  }
  async hasParent(userId: string) {
    return this.parents.has(userId);
  }
  async hasCoach(userId: string) {
    return this.coaches.has(userId);
  }
  async playerParent(playerId: string) {
    const player = this.players.get(playerId);
    if (!player) return null;
    const user = this.users.get(player.parentId);
    if (!user) return null;
    return { parentId: player.parentId, role: user.role };
  }
  async countPlayers(parentId: string) {
    let total = 0;
    for (const player of this.players.values()) {
      if (player.parentId === parentId) total += 1;
    }
    return total;
  }
  async safetyHold(userId: string) {
    return this.safety.has(userId);
  }
  async deletePlayer(playerId: string) {
    return this.players.delete(playerId);
  }
  async deletePlayersForParent(parentId: string) {
    for (const [id, player] of this.players) {
      if (player.parentId === parentId) this.players.delete(id);
    }
  }
  async deleteStraySubscriptions(parentId: string) {
    this.subscriptions.delete(parentId);
  }
  async anonymizeParent(userId: string) {
    await this.anonymizeUser(userId);
    const parent = this.parents.get(userId);
    if (parent) parent.displayName = "Deleted account";
  }
  async deleteParentUser(userId: string) {
    this.subscriptions.delete(userId);
    this.parents.delete(userId);
    const user = this.users.get(userId);
    if (user?.role === "parent") this.users.delete(userId);
  }
  async anonymizeUser(userId: string) {
    const user = this.users.get(userId);
    if (!user) return;
    user.email = deletedAccountEmail(userId);
    user.phone = null;
  }
  async anonymizeCoach(userId: string) {
    await this.anonymizeUser(userId);
    const coach = this.coaches.get(userId);
    if (!coach) return;
    coach.fullName = "Deleted account";
    coach.foundingCoach = false;
    coach.foundingNumber = null;
    if (coach.status === "approved" || coach.status === "pending") coach.status = "suspended";
  }
  async deleteCoachAccount(userId: string) {
    this.views.delete(userId);
    this.requests.delete(userId);
    this.subscriptions.delete(userId);
    this.coaches.delete(userId);
    this.parents.delete(userId);
    await this.deletePlayersForParent(userId);
    this.users.delete(userId);
  }
  async deleteUser(userId: string) {
    this.users.delete(userId);
  }
}

const PLAYER_A = "11111111-1111-4111-8111-111111111111";
const PLAYER_B = "22222222-2222-4222-8222-222222222222";

function parentWithPlayers(store: MemoryStore, count: 1 | 2) {
  store.users.set("user_parent", {
    id: "user_parent",
    role: "parent",
    email: "parent@example.com",
    phone: "555",
  });
  store.parents.set("user_parent", { userId: "user_parent", displayName: "Pat Parent" });
  store.subscriptions.add("user_parent");
  store.players.set(PLAYER_A, { id: PLAYER_A, parentId: "user_parent" });
  if (count === 2) store.players.set(PLAYER_B, { id: PLAYER_B, parentId: "user_parent" });
}

test("deleting one of two profiles leaves the parent and the other profile", async () => {
  const store = new MemoryStore();
  parentWithPlayers(store, 2);
  const result = await removePlayerAsAdmin(store, PLAYER_A);
  assert.deepEqual(result, { ok: true, parent: "kept" });
  assert.equal(store.players.has(PLAYER_A), false);
  assert.equal(store.players.has(PLAYER_B), true);
  assert.equal(store.users.get("user_parent")?.email, "parent@example.com");
  assert.equal(store.parents.has("user_parent"), true);
});

test("deleting the last parent profile removes that parent account", async () => {
  const store = new MemoryStore();
  parentWithPlayers(store, 1);
  const result = await removePlayerAsAdmin(store, PLAYER_A);
  assert.deepEqual(result, { ok: true, parent: "removed" });
  assert.equal(store.players.size, 0);
  assert.equal(store.parents.has("user_parent"), false);
  assert.equal(store.users.has("user_parent"), false);
  assert.equal(store.subscriptions.has("user_parent"), false);
});

test("a safety report keeps an anonymized parent when the last profile is deleted", async () => {
  const store = new MemoryStore();
  parentWithPlayers(store, 1);
  store.safety.add("user_parent");
  const result = await removePlayerAsAdmin(store, PLAYER_A);
  assert.deepEqual(result, { ok: true, parent: "anonymized" });
  assert.equal(store.users.get("user_parent")?.email, deletedAccountEmail("user_parent"));
  assert.equal(store.users.get("user_parent")?.phone, null);
  assert.equal(store.parents.get("user_parent")?.displayName, "Deleted account");
  assert.equal(store.players.size, 0);
});

test("deleting an admin test player does not remove the admin account", async () => {
  const store = new MemoryStore();
  store.users.set("user_admin", {
    id: "user_admin",
    role: "admin",
    email: "admin@example.com",
    phone: null,
  });
  store.parents.set("user_admin", { userId: "user_admin", displayName: "Admin" });
  store.players.set(PLAYER_A, { id: PLAYER_A, parentId: "user_admin" });
  const result = await removePlayerAsAdmin(store, PLAYER_A);
  assert.deepEqual(result, { ok: true, parent: "kept" });
  assert.equal(store.players.size, 0);
  assert.equal(store.users.get("user_admin")?.email, "admin@example.com");
  assert.equal(store.parents.has("user_admin"), true);
});

test("a missing player is a no-op", async () => {
  const store = new MemoryStore();
  const result = await removePlayerAsAdmin(store, PLAYER_A);
  assert.deepEqual(result, { ok: false, reason: "missing" });
});

test("user.deleted removes a parent, their players, and the user row", async () => {
  const store = new MemoryStore();
  parentWithPlayers(store, 2);
  assert.equal(await removeClerkUser(store, "user_parent"), "removed");
  assert.equal(store.players.size, 0);
  assert.equal(store.parents.has("user_parent"), false);
  assert.equal(store.users.has("user_parent"), false);
  assert.equal(store.subscriptions.has("user_parent"), false);
  assert.equal(await removeClerkUser(store, "user_parent"), "absent");
});

test("user.deleted removes a coach and the rows that would block the delete", async () => {
  const store = new MemoryStore();
  store.users.set("user_coach", {
    id: "user_coach",
    role: "coach",
    email: "coach@example.com",
    phone: "555",
  });
  store.coaches.set("user_coach", { userId: "user_coach", fullName: "Casey Coach", status: "approved" });
  store.views.add("user_coach");
  store.requests.add("user_coach");
  assert.equal(await removeClerkUser(store, "user_coach"), "removed");
  assert.equal(store.users.has("user_coach"), false);
  assert.equal(store.coaches.has("user_coach"), false);
  assert.equal(store.views.has("user_coach"), false);
  assert.equal(store.requests.has("user_coach"), false);
  assert.equal(await removeClerkUser(store, "user_coach"), "absent");
});

test("user.deleted anonymizes a coach when a safety report must be kept", async () => {
  const store = new MemoryStore();
  store.users.set("user_coach", {
    id: "user_coach",
    role: "coach",
    email: "coach@example.com",
    phone: "555",
  });
  store.coaches.set("user_coach", {
    userId: "user_coach",
    fullName: "Casey Coach",
    status: "approved",
    foundingCoach: true,
    foundingNumber: 12,
  });
  store.requests.add("user_coach");
  store.safety.add("user_coach");
  assert.equal(await removeClerkUser(store, "user_coach"), "anonymized");
  assert.equal(store.users.get("user_coach")?.email, deletedAccountEmail("user_coach"));
  assert.equal(store.users.get("user_coach")?.phone, null);
  assert.equal(store.coaches.get("user_coach")?.fullName, "Deleted account");
  assert.equal(store.coaches.get("user_coach")?.status, "suspended");
  assert.equal(store.coaches.get("user_coach")?.foundingCoach, false);
  assert.equal(store.coaches.get("user_coach")?.foundingNumber, null);
  assert.equal(store.requests.has("user_coach"), true);
  assert.equal(await removeClerkUser(store, "user_coach"), "anonymized");
});

test("user.deleted of an unknown id does nothing", async () => {
  const store = new MemoryStore();
  assert.equal(await removeClerkUser(store, "user_missing"), "absent");
});

test("user.deleted of an admin removes test players and the admin row", async () => {
  const store = new MemoryStore();
  store.users.set("user_admin", {
    id: "user_admin",
    role: "admin",
    email: "admin@example.com",
    phone: null,
  });
  store.parents.set("user_admin", { userId: "user_admin", displayName: "Admin" });
  store.players.set(PLAYER_A, { id: PLAYER_A, parentId: "user_admin" });
  assert.equal(await removeClerkUser(store, "user_admin"), "removed");
  assert.equal(store.players.size, 0);
  assert.equal(store.users.has("user_admin"), false);
  assert.equal(await removeClerkUser(store, "user_admin"), "absent");
});

test("privacy and terms describe staff player removal and sign-in deletion", () => {
  assert.match(privacy, /Staff can delete a profile from the admin page right away/);
  assert.match(privacy, /A profile staff deletes, or one removed because the account or sign-in was closed, is erased right away/);
  assert.match(privacy, /until the sign-in account is deleted/);
  assert.match(privacy, /Staff can delete a profile\*\* from the admin page/);
  assert.match(privacy, /That button does not delete the sign-in/);
  assert.match(privacy, /If you delete your sign-in account with our sign-in provider \(Clerk\)/);
  assert.match(privacy, /When a safety report must be kept for 5 years/);
  assert.match(terms, /remove a player profile from the admin tools/);
  assert.match(terms, /If your sign-in account is deleted, we delete the matching Player Pool records/);
  assert.doesNotMatch(privacy.replace(/Coach Eric LLC/g, ""), /\bEric\b|O'Hair/);
  assert.doesNotMatch(terms.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
});
