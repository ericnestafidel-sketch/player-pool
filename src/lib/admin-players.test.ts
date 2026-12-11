import assert from "node:assert/strict";
import test from "node:test";
import { adminGate, adminPlayerDeleteIntent } from "@/lib/admin-players";
import { VERIFY_EMAIL_PATH } from "@/lib/verified-email";

const PLAYER = "33333333-3333-4333-8333-333333333333";

test("only a verified admin can delete a player", () => {
  assert.deepEqual(adminGate(null, false), { ok: false, redirectTo: "/sign-in" });
  assert.deepEqual(adminGate(null, true), { ok: false, redirectTo: "/sign-in" });
  assert.deepEqual(
    adminGate({ role: "admin", emailVerified: false }, false),
    { ok: false, redirectTo: VERIFY_EMAIL_PATH },
  );
  assert.deepEqual(
    adminGate({ role: "parent", emailVerified: false }, true),
    { ok: false, redirectTo: VERIFY_EMAIL_PATH },
  );
  assert.deepEqual(adminGate({ role: "parent", emailVerified: true }, false), { ok: false, redirectTo: "/" });
  assert.deepEqual(adminGate({ role: "coach", emailVerified: true }, false), { ok: false, redirectTo: "/" });
  assert.deepEqual(adminGate({ role: "admin", emailVerified: true }, false), { ok: true });
  assert.deepEqual(adminGate({ role: "parent", emailVerified: true }, true), { ok: true });
  assert.deepEqual(adminGate({ role: null, emailVerified: true }, true), { ok: true });
});

test("a player delete waits for an explicit confirm", () => {
  assert.deepEqual(adminPlayerDeleteIntent({ playerId: "", confirm: "yes" }), { action: "reject" });
  assert.deepEqual(adminPlayerDeleteIntent({ playerId: "not-a-uuid", confirm: "yes" }), { action: "reject" });
  assert.deepEqual(adminPlayerDeleteIntent({ playerId: PLAYER, confirm: "" }), {
    action: "confirm",
    playerId: PLAYER,
  });
  assert.deepEqual(adminPlayerDeleteIntent({ playerId: "  " + PLAYER + "  ", confirm: "no" }), {
    action: "confirm",
    playerId: PLAYER,
  });
  assert.deepEqual(adminPlayerDeleteIntent({ playerId: PLAYER, confirm: "yes" }), {
    action: "delete",
    playerId: PLAYER,
  });
});
