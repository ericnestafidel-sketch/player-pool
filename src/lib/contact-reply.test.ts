import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  RECENT_CONTACT_FIELDS,
  RECENT_CONTACTS_LIMIT,
  REPLY_NUDGE_AFTER_MS,
  formatCountyState,
  formatFirstReplyTime,
  isRecipientReply,
  recentContactRows,
  replyNudgeDue,
  replySpeedMetrics,
  stuckContact,
  type RecentContactInput,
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

function recentInput(overrides: Partial<RecentContactInput> = {}): RecentContactInput {
  return {
    createdAt: new Date("2026-12-22T15:00:00.000Z"),
    firstReplyAt: null,
    nudgeSentAt: null,
    adminTest: false,
    ageGroup: "12U",
    county: "Montgomery",
    state: "IN",
    ...overrides,
  };
}

test("recent contacts exclude TEST / adminTest rows and keep newest real contacts", () => {
  const rows = recentContactRows([
    recentInput({
      createdAt: new Date("2026-12-20T12:00:00.000Z"),
      firstReplyAt: new Date("2026-12-20T12:29:00.000Z"),
    }),
    recentInput({
      createdAt: new Date("2026-12-22T18:00:00.000Z"),
      adminTest: true,
      ageGroup: "10U",
    }),
    recentInput({
      createdAt: new Date("2026-12-21T09:00:00.000Z"),
      firstReplyAt: new Date("2026-12-21T12:12:00.000Z"),
      nudgeSentAt: new Date("2026-12-22T09:00:00.000Z"),
      ageGroup: "14U",
      county: "Marion County",
    }),
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.ageGroup, "14U");
  assert.equal(rows[0]?.status, "Replied");
  assert.equal(rows[0]?.nudgeSent, "Yes");
  assert.equal(rows[0]?.location, "Marion County, IN");
  assert.equal(rows[1]?.ageGroup, "12U");
  assert.equal(rows[1]?.status, "Replied");
  assert.equal(rows[1]?.replyTime, "29 min");
  assert.equal(rows[1]?.nudgeSent, "No");
  assert.equal(
    recentContactRows(
      Array.from({ length: RECENT_CONTACTS_LIMIT + 5 }, (_, index) =>
        recentInput({ createdAt: new Date(Date.UTC(2026, 11, 1, 0, index)) }),
      ),
    ).length,
    RECENT_CONTACTS_LIMIT,
  );
});

test("recent contact rows expose only non-PII fields", () => {
  const [row] = recentContactRows([
    recentInput({
      firstReplyAt: new Date("2026-12-22T18:12:00.000Z"),
    }),
  ]);
  assert.ok(row);
  assert.deepEqual(Object.keys(row).sort(), [...RECENT_CONTACT_FIELDS].sort());
  const serialized = JSON.stringify(row);
  assert.doesNotMatch(serialized, /@/);
  assert.doesNotMatch(serialized, /Player #/);
  assert.doesNotMatch(serialized, /\btown\b/i);
  assert.doesNotMatch(serialized, /\bphone\b/i);
  assert.doesNotMatch(serialized, /\bemail\b/i);
  assert.doesNotMatch(serialized, /\bmessage\b/i);
  assert.equal(row.location, "Montgomery County, IN");
  assert.equal(formatCountyState("Montgomery County", "IN"), "Montgomery County, IN");
});

test("first-reply times format as minutes, hours and minutes, or a dash while waiting", () => {
  const sent = new Date("2026-12-22T15:00:00.000Z");
  assert.equal(formatFirstReplyTime(sent, new Date("2026-12-22T15:29:00.000Z")), "29 min");
  assert.equal(formatFirstReplyTime(sent, new Date("2026-12-22T18:12:00.000Z")), "3h 12m");
  assert.equal(formatFirstReplyTime(sent, new Date("2026-12-22T17:00:00.000Z")), "2h");
  assert.equal(formatFirstReplyTime(sent, null), "—");
  const [waiting] = recentContactRows([recentInput({ firstReplyAt: null })]);
  assert.equal(waiting?.status, "Waiting");
  assert.equal(waiting?.replyTime, "—");
});

test("recent contacts query and admin table stay free of personal data", () => {
  const source = readFileSync(path.join(process.cwd(), "src/lib/contact-reply.ts"), "utf8");
  const loaderStart = source.indexOf("export async function loadRecentContacts");
  const loader = source.slice(loaderStart, source.indexOf("export async function unansweredNudgeBanner"));
  assert.match(loader, /eq\(players\.adminTest, false\)/);
  assert.match(loader, /RECENT_CONTACTS_LIMIT/);
  for (const field of [
    "contactRequests.message",
    "players.publicNumber",
    "users.email",
    "players.parentId",
    "contactRequests.coachId",
  ]) {
    assert.equal(loader.includes(field), false, field);
  }
  const page = readFileSync(path.join(process.cwd(), "src/app/(private)/admin/contacts/page.tsx"), "utf8");
  assert.match(page, /This page does not show emails, phones, towns, or parent names/);
  const recent = page.slice(page.indexOf("Recent contacts"));
  assert.match(recent, /County \/ State/);
  assert.match(recent, /Time to first reply/);
  assert.match(recent, /Nudge sent/);
  assert.doesNotMatch(recent, /Player #/);
  assert.doesNotMatch(recent, /playerLabel/);
  assert.doesNotMatch(recent, /\btown\b/i);
  assert.doesNotMatch(recent, /\bemail\b/i);
  assert.doesNotMatch(recent, /\bphone\b/i);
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
