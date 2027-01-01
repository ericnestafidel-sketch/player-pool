import assert from "node:assert/strict";
import test from "node:test";
import {
  DRAFT_FINISH_LATER_SUBJECT,
  DRAFT_RESUME_REMINDER_SUBJECT,
  DRAFT_RESUME_STALL_MS,
  canSendDraftResumeReminder,
  canSendRequestedDraftResume,
  draftFinishLaterCopy,
  draftResumeCopyIsPrivate,
  draftResumeReminderCopy,
  draftResumeUrl,
  signDraftDeleteToken,
  signDraftResumeToken,
  verifyDraftDeleteToken,
  verifyDraftResumeToken,
  type DraftResumeReminder,
  type RequestedDraftResume,
} from "@/lib/draft-resume";

const SECRET = "test-action-token-secret";
const NOW = new Date("2026-12-29T04:00:00.000Z");
const DRAFT_A = "11111111-1111-4111-8111-111111111111";
const DRAFT_B = "22222222-2222-4222-8222-222222222222";

function withSecret<T>(run: () => T): T {
  const previous = process.env.ACTION_TOKEN_SECRET;
  process.env.ACTION_TOKEN_SECRET = SECRET;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.ACTION_TOKEN_SECRET;
    else process.env.ACTION_TOKEN_SECRET = previous;
  }
}

function draft(partial: Partial<DraftResumeReminder> = {}): DraftResumeReminder {
  return {
    email: "parent@example.com",
    resumeSentAt: null,
    rescueSentAt: null,
    unsubscribedAt: null,
    completedAt: null,
    updatedAt: new Date(NOW.getTime() - DRAFT_RESUME_STALL_MS),
    audience: "parent",
    ...partial,
  };
}

test("resume tokens expire after 7 days and only reopen the signed draft", () => {
  withSecret(() => {
    const tokenA = signDraftResumeToken(DRAFT_A, NOW);
    const tokenB = signDraftResumeToken(DRAFT_B, NOW);
    assert.ok(tokenA);
    assert.ok(tokenB);
    assert.notEqual(tokenA, tokenB);
    const ok = verifyDraftResumeToken(tokenA, NOW);
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.draftId, DRAFT_A);
    const other = verifyDraftResumeToken(tokenB, NOW);
    assert.equal(other.ok, true);
    if (other.ok) assert.equal(other.draftId, DRAFT_B);
    const expired = verifyDraftResumeToken(tokenA, new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000));
    assert.equal(expired.ok, false);
    if (!expired.ok) assert.equal(expired.reason, "expired");
    const forged = verifyDraftResumeToken(`${tokenA}x`, NOW);
    assert.equal(forged.ok, false);
    const deleteToken = signDraftDeleteToken(DRAFT_A, NOW);
    assert.ok(deleteToken);
    const wrongPurpose = verifyDraftResumeToken(deleteToken, NOW);
    assert.equal(wrongPurpose.ok, false);
    const deleted = verifyDraftDeleteToken(deleteToken, NOW);
    assert.equal(deleted.ok, true);
    if (deleted.ok) assert.equal(deleted.draftId, DRAFT_A);
  });
});

test("the unfinished-listing reminder sends at most once and never after finish", () => {
  assert.equal(canSendDraftResumeReminder(draft(), NOW), true);
  assert.equal(
    canSendDraftResumeReminder(draft({ updatedAt: new Date(NOW.getTime() - 10 * 60 * 1000) }), NOW),
    false,
  );
  assert.equal(canSendDraftResumeReminder(draft({ resumeSentAt: NOW }), NOW), false);
  assert.equal(canSendDraftResumeReminder(draft({ rescueSentAt: NOW }), NOW), false);
  assert.equal(canSendDraftResumeReminder(draft({ unsubscribedAt: NOW }), NOW), false);
  assert.equal(canSendDraftResumeReminder(draft({ completedAt: NOW }), NOW), false);
  assert.equal(canSendDraftResumeReminder(draft({ email: null }), NOW), false);
  assert.equal(canSendDraftResumeReminder(draft({ audience: "coach" }), NOW), false);
  assert.match(draftResumeUrl("signed-token"), /\/resume-draft\/signed-token$/);
  const copy = draftResumeReminderCopy({
    resumeUrl: "https://player-pool.net/resume-draft/token",
    unsubscribeUrl: "https://player-pool.net/unsubscribe/rescue/token",
    deleteUrl: "https://player-pool.net/draft/delete/token",
  });
  assert.equal(copy.subject, DRAFT_RESUME_REMINDER_SUBJECT);
  assert.equal(copy.subject, "Your Player Pool listing is almost done");
  assert.match(copy.text, /does not sign anyone in/);
  assert.match(copy.text, /expires in 7 days/);
  assert.match(copy.text, /Delete this draft/);
  assert.equal(draftResumeCopyIsPrivate(copy.text), true);
  assert.doesNotMatch(copy.text, /Player #|parent@example.com|2014|Hamilton|Catcher/);
});

function requested(partial: Partial<RequestedDraftResume> = {}): RequestedDraftResume {
  return {
    email: "parent@example.com",
    resumeSentAt: null,
    rescueSentAt: null,
    unsubscribedAt: null,
    completedAt: null,
    audience: "parent",
    ...partial,
  };
}

test("a requested finish-later link sends immediately and counts as the one unfinished-listing email", () => {
  assert.equal(canSendRequestedDraftResume(requested()), true);
  assert.equal(canSendRequestedDraftResume(requested({ resumeSentAt: NOW })), false);
  assert.equal(canSendRequestedDraftResume(requested({ rescueSentAt: NOW })), false);
  assert.equal(canSendRequestedDraftResume(requested({ unsubscribedAt: NOW })), false);
  assert.equal(canSendRequestedDraftResume(requested({ completedAt: NOW })), false);
  assert.equal(canSendRequestedDraftResume(requested({ email: null })), false);
  assert.equal(canSendRequestedDraftResume(requested({ audience: "coach" })), false);
  assert.equal(canSendDraftResumeReminder(draft({ resumeSentAt: NOW }), NOW), false);
  const copy = draftFinishLaterCopy({
    resumeUrl: "https://player-pool.net/resume-draft/token",
    unsubscribeUrl: "https://player-pool.net/unsubscribe/rescue/token",
    deleteUrl: "https://player-pool.net/draft/delete/token",
  });
  assert.equal(copy.subject, DRAFT_FINISH_LATER_SUBJECT);
  assert.equal(copy.subject, "Your Player Pool listing link");
  assert.match(copy.text, /You asked for a link to finish/);
  assert.match(copy.text, /does not sign anyone in/);
  assert.match(copy.text, /expires in 7 days/);
  assert.match(copy.text, /will not send another reminder/);
  assert.match(copy.text, /Delete this draft/);
  assert.equal(draftResumeCopyIsPrivate(copy.text), true);
  assert.doesNotMatch(copy.text, /Player #|parent@example.com|2014|Hamilton|Catcher/);
});
