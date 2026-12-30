import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { coachMissingLinkFlag, coachProofLines, NO_COACH_LINK_FLAG } from "@/lib/coach-proof";

test("admin proof lines name the type and never link a reference email", () => {
  const lines = coachProofLines({
    verifyUrl: "https://example.com/team",
    proofPlatform: "usssa",
    proofTeamId: "Indy Bandits",
    verifyByEmail: true,
    references: [{ name: "Pat Director", role: "League director", contact: "pat@league.example" }],
  });
  assert.equal(lines[0]?.label, "Team or club page");
  assert.equal(lines[0]?.href, "https://example.com/team");
  assert.equal(lines[1]?.label, "USSSA");
  assert.equal(lines[1]?.value, "Indy Bandits");
  assert.equal(lines[1]?.href, null);
  assert.match(lines[2]?.label ?? "", /admins only/);
  assert.match(lines[2]?.value ?? "", /pat@league.example/);
  assert.equal(lines[2]?.href, null);
  assert.equal(lines[3]?.label, "Email request");
  assert.match(lines[3]?.value ?? "", /not enough/);
});

test("privacy and terms say admins alone see a reference email and a team ID", () => {
  const root = process.cwd();
  const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
  const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");
  const conduct = readFileSync(path.join(root, "src/content/legal/conduct.md"), "utf8");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /reference's name and email/);
    assert.match(doc, /team ID/);
    assert.match(doc, /Admins see them/);
    assert.match(doc, /verif/i);
    assert.match(doc, /not public|not on public pages|They are not public/);
    assert.match(doc, /optional/i);
    assert.match(doc, /may verify another way/);
    assert.doesNotMatch(doc, /at least one verifiable item/i);
  }
  assert.match(conduct, /verification link is optional/i);
  assert.match(conduct, /may verify another way/);
  assert.match(privacy, /eligibility confirmation/);
  assert.match(terms, /eligibility confirmation/);
  assert.match(conduct, /required box/);
});

test("the no-link flag shows for admin review when no verification URL was given", () => {
  assert.equal(coachMissingLinkFlag(null), NO_COACH_LINK_FLAG);
  assert.equal(coachMissingLinkFlag(""), NO_COACH_LINK_FLAG);
  assert.equal(coachMissingLinkFlag("https://example.com/team"), null);
  const admin = readFileSync(path.join(process.cwd(), "src/app/(private)/admin/page.tsx"), "utf8");
  assert.match(admin, /coachMissingLinkFlag/);
  assert.match(admin, /No link given, verify manually/);
  assert.match(admin, /coach.status === "pending"/);
});
