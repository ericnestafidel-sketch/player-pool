import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  REPLY_NUDGE_AFTER_MS,
  isRecipientReply,
  replyNudgeDue,
  replySpeedMetrics,
  stuckContact,
  type ReplyContact,
} from "@/lib/contact-reply";
import {
  contactNudgeCopy,
  contactSentCopy,
  marketplaceCopyIsPrivate,
} from "@/lib/marketplace-mail";

const NOW = new Date("2026-12-24T15:00:00.000Z");

function contact(overrides: Partial<ReplyContact> = {}): ReplyContact {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    createdAt: new Date(NOW.getTime() - REPLY_NUDGE_AFTER_MS),
    openedBy: "coach",
    firstReplyAt: null,
    nudgeSentAt: null,
    declinedAt: null,
    status: "sent",
    adminTest: false,
    paused: false,
    deletedAt: null,
    needClosed: false,
    ...overrides,
  };
}

test("a reply nudge is due once, 24 hours after an unanswered contact", () => {
  assert.equal(replyNudgeDue(contact(), NOW), true);
  assert.equal(replyNudgeDue(contact({ createdAt: new Date(NOW.getTime() - REPLY_NUDGE_AFTER_MS + 1000) }), NOW), false);
  assert.equal(replyNudgeDue(contact({ firstReplyAt: NOW }), NOW), false);
  assert.equal(replyNudgeDue(contact({ nudgeSentAt: NOW }), NOW), false);
  assert.equal(replyNudgeDue(contact({ declinedAt: NOW }), NOW), false);
  assert.equal(replyNudgeDue(contact({ needClosed: true }), NOW), false);
  assert.equal(replyNudgeDue(contact({ adminTest: true }), NOW), false);
});

test("only the recipient's reply counts, and a sender follow-up does not", () => {
  assert.equal(isRecipientReply("coach", "parent"), true);
  assert.equal(isRecipientReply("coach", "coach"), false);
  assert.equal(isRecipientReply("parent", "coach"), true);
  assert.equal(isRecipientReply("parent", "parent"), false);
});

test("stuck contacts are unanswered for more than 24 hours and skip TEST rows", () => {
  assert.equal(stuckContact(contact(), NOW), true);
  assert.equal(stuckContact(contact({ firstReplyAt: NOW }), NOW), false);
  assert.equal(stuckContact(contact({ adminTest: true }), NOW), false);
  assert.equal(stuckContact(contact({ declinedAt: NOW }), NOW), false);
});

test("reply-speed metrics report rate, 24-hour share, median, and average", () => {
  const metrics = replySpeedMetrics([
    { createdAt: new Date("2026-12-20T00:00:00.000Z"), firstReplyAt: new Date("2026-12-20T06:00:00.000Z") },
    { createdAt: new Date("2026-12-20T00:00:00.000Z"), firstReplyAt: new Date("2026-12-21T12:00:00.000Z") },
    { createdAt: new Date("2026-12-20T00:00:00.000Z"), firstReplyAt: null },
    {
      createdAt: new Date("2026-12-20T00:00:00.000Z"),
      firstReplyAt: new Date("2026-12-20T01:00:00.000Z"),
      adminTest: true,
    },
  ]);
  assert.equal(metrics.total, 3);
  assert.equal(metrics.replied, 2);
  assert.equal(metrics.replyRate, 2 / 3);
  assert.equal(metrics.repliedWithin24h, 1);
  assert.equal(metrics.repliedWithin24hRate, 1 / 3);
  assert.equal(metrics.medianMs, (6 * 60 * 60 * 1000 + 36 * 60 * 60 * 1000) / 2);
  assert.equal(metrics.averageMs, (6 * 60 * 60 * 1000 + 36 * 60 * 60 * 1000) / 2);
});

test("nudge and sent emails contain no child identifiers or contact details", () => {
  const nudge = contactNudgeCopy({
    inboxLink: "https://player-pool.net/parent/inbox/abc",
    declineLink: "https://player-pool.net/contact-nudge/token",
  });
  const sent = contactSentCopy({ inboxLink: "https://player-pool.net/coach/messages/abc" });
  for (const text of [nudge.subject, nudge.text, sent.subject, sent.text]) {
    assert.equal(marketplaceCopyIsPrivate(text), true, text);
    assert.doesNotMatch(text, /Player #/);
    assert.doesNotMatch(text, /@/);
    assert.doesNotMatch(text, /\btown\b/i);
    assert.doesNotMatch(text, /\bphone\b/i);
  }
  assert.match(nudge.text, /parent\/inbox/);
  assert.match(nudge.text, /Not a fit/);
});

test("nudge jobs piggyback the daily cron and GET decline pages do not close a thread", () => {
  const cron = readFileSync(path.join(process.cwd(), "src/app/api/cron/season-expire/route.ts"), "utf8");
  assert.match(cron, /runReplyNudges/);
  const page = readFileSync(path.join(process.cwd(), "src/app/contact-nudge/[token]/page.tsx"), "utf8");
  const load = page.slice(page.indexOf("async function Decline"));
  assert.match(page, /applyContactDecline/);
  assert.doesNotMatch(load, /applyContactDecline/);
  const vercel = readFileSync(path.join(process.cwd(), "vercel.json"), "utf8");
  assert.equal((vercel.match(/"schedule"/g) ?? []).length, 2);
});
