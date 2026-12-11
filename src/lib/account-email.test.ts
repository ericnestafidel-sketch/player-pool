import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAccountEmail, planAccountEmailClaim } from "@/lib/account-email";

test("account emails are trimmed and lowercased", () => {
  assert.equal(normalizeAccountEmail("  Parent@Gmail.com "), "parent@gmail.com");
});

test("a parent login with a new Clerk id relinks the existing parent account", () => {
  assert.equal(
    planAccountEmailClaim({
      userId: "user_new",
      intendedRole: "parent",
      byIdRole: null,
      emailOwnerId: "user_old",
      emailOwnerRole: "parent",
    }),
    "relink",
  );
});

test("a coach login with a new Clerk id relinks the existing coach account", () => {
  assert.equal(
    planAccountEmailClaim({
      userId: "user_new",
      intendedRole: "coach",
      byIdRole: null,
      emailOwnerId: "user_old",
      emailOwnerRole: "coach",
    }),
    "relink",
  );
});

test("the same Clerk id with a matching role is ready, and a new mailbox is an insert", () => {
  assert.equal(
    planAccountEmailClaim({
      userId: "user_same",
      intendedRole: "parent",
      byIdRole: "parent",
      emailOwnerId: "user_same",
      emailOwnerRole: "parent",
    }),
    "ready",
  );
  assert.equal(
    planAccountEmailClaim({
      userId: "user_new",
      intendedRole: "parent",
      byIdRole: null,
      emailOwnerId: null,
      emailOwnerRole: null,
    }),
    "insert",
  );
});

test("a mailbox that already belongs to the other role is blocked", () => {
  assert.equal(
    planAccountEmailClaim({
      userId: "user_new",
      intendedRole: "parent",
      byIdRole: null,
      emailOwnerId: "user_coach",
      emailOwnerRole: "coach",
    }),
    "blocked",
  );
  assert.equal(
    planAccountEmailClaim({
      userId: "user_new",
      intendedRole: "coach",
      byIdRole: "parent",
      emailOwnerId: "user_new",
      emailOwnerRole: "parent",
    }),
    "blocked",
  );
});
