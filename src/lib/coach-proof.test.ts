import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { coachProofLines } from "@/lib/coach-proof";

test("admin proof lines name the type and never link a reference email", () => {
  const lines = coachProofLines({
    verifyUrl: "https://example.com/team",
    proofPlatform: "usssa",
    proofTeamId: "Indy Bandits",
    verifyByEmail: true,
    references: [{ name: "Pat Director", role: "League director", contact: "pat@league.example" }],
  });
  assert.equal(lines[0]?.label, "Link");
  assert.equal(lines[0]?.href, "https://example.com/team");
  assert.equal(lines[1]?.label, "USSSA");
  assert.equal(lines[1]?.value, "Indy Bandits");
  assert.equal(lines[1]?.href, null);
  assert.match(lines[2]?.label ?? "", /admins only/);
  assert.match(lines[2]?.value ?? "", /pat@league.example/);
  assert.equal(lines[2]?.href, null);
  assert.equal(lines[3]?.label, "Verify by email");
  assert.match(lines[3]?.value ?? "", /account address/);
});

test("privacy and terms say admins alone see a reference email and a team ID", () => {
  const root = process.cwd();
  const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
  const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /reference's name and email|reference's name and email, and a team ID|name and email of a league director/i);
    assert.match(doc, /team ID/);
    assert.match(doc, /Admins see them/);
    assert.match(doc, /verif/i);
    assert.match(doc, /not public|not on public pages|They are not public/);
  }
});
