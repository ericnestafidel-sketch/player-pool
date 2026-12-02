import assert from "node:assert/strict";
import test from "node:test";
import { ADD_PLAYER_PATH, addPlayerRedirect } from "@/lib/parent-nudge";

test("add-player redirect is only for parents with no players", () => {
  assert.equal(addPlayerRedirect("parent", 0, null), ADD_PLAYER_PATH);
  assert.equal(addPlayerRedirect("parent", 0, "/parent"), ADD_PLAYER_PATH);
  assert.equal(addPlayerRedirect("parent", 0, "/continue"), ADD_PLAYER_PATH);
  assert.equal(addPlayerRedirect("parent", 0, "/parent/player/new"), null);
  assert.equal(addPlayerRedirect("parent", 0, "/parent/inbox"), null);
  assert.equal(addPlayerRedirect("parent", 0, "/board"), null);
  assert.equal(addPlayerRedirect("parent", 1, null), null);
  assert.equal(addPlayerRedirect("parent", 1, "/parent"), null);
  assert.equal(addPlayerRedirect("admin", 0, null), null);
  assert.equal(addPlayerRedirect("coach", 0, null), null);
  assert.equal(addPlayerRedirect(null, 0, null), null);
});
