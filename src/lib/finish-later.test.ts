import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { FUNNEL_EVENTS } from "@/lib/funnel";
import { LEGAL_VERSION } from "@/lib/legal";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("finish-later reuses the signed resume link and keeps one unfinished-listing email", () => {
  const store = read("src/lib/draft-store.ts");
  const resume = read("src/lib/draft-resume.ts");
  const reminder = store.slice(store.indexOf("export async function sendDueDraftResumeReminders"));
  const requested = store.slice(store.indexOf("export async function sendRequestedParentDraftResume"));
  assert.match(resume, /canSendRequestedDraftResume/);
  assert.match(resume, /draftFinishLaterCopy/);
  assert.match(requested, /signDraftResumeToken/);
  assert.match(requested, /draftResumeUrl/);
  assert.match(requested, /sendNotificationsEmail/);
  assert.match(requested, /unsubscribedAt/);
  assert.match(requested, /alreadySent: true/);
  assert.match(reminder, /canSendDraftResumeReminder/);
  assert.match(resume, /draft.resumeSentAt \|\| draft.rescueSentAt \|\| draft.unsubscribedAt \|\| draft.completedAt/);
  assert.equal(FUNNEL_EVENTS.includes("finish_later_requested"), true);
  assert.equal(LEGAL_VERSION, "2027-01-02");
});

test("finish-later legal copy stays free of lawyer-review claims and child details", () => {
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  for (const doc of [privacy, terms]) {
    assert.match(doc, /finish later/);
    assert.match(doc, /14 days/);
    assert.match(doc, /one unfinished-listing email|at most one unfinished-listing email|at most \*\*one\*\* unfinished-listing email/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
  }
  assert.match(privacy, /does not include a child's name, birth year, team, town, Player #/);
  assert.match(privacy, /Saved sign-up draft, including an adult email after a preview finish-later request/);
});
