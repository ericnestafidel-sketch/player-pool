import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { signActionToken, verifyActionToken } from "@/lib/action-token";
import {
  FILL_CHECK_AFTER_MS,
  FILL_CHECK_CAP_MS,
  FILL_CHECK_REMINDER_AFTER_MS,
  fillCheckAskDue,
  fillCheckReminderDue,
  fillCheckSilenceArchives,
} from "@/lib/need-fill-check";
import { marketplaceCopyIsPrivate, needFillCheckCopy, needFilledConfirmCopy } from "@/lib/marketplace-mail";

const NOW = new Date("2026-12-24T15:00:00.000Z");
const SECRET = "test-action-token-secret";
const NEED = "11111111-1111-4111-8111-111111111111";
const CHECK = "22222222-2222-4222-8222-222222222222";

function due(overrides: Partial<Parameters<typeof fillCheckAskDue>[0]> = {}) {
  return fillCheckAskDue({
    needOpen: true,
    coachApproved: true,
    coachHasEmail: true,
    realContactOnly: true,
    firstContactAt: new Date(NOW.getTime() - FILL_CHECK_AFTER_MS),
    lastAskSentAt: null,
    pendingUnanswered: false,
    lastAnswer: null,
    lastAnsweredAt: null,
    now: NOW,
    ...overrides,
  });
}

test("a filled-check ask is due 48 hours after the first real contact", () => {
  assert.equal(due(), true);
  assert.equal(due({ firstContactAt: new Date(NOW.getTime() - FILL_CHECK_AFTER_MS + 1000) }), false);
  assert.equal(due({ firstContactAt: null }), false);
});

test("unclaimed coaches, closed Needs, and TEST-only contacts get no filled-check email", () => {
  assert.equal(due({ coachApproved: false }), false);
  assert.equal(due({ coachHasEmail: false }), false);
  assert.equal(due({ needOpen: false }), false);
  assert.equal(due({ realContactOnly: false }), false);
});

test("a still-looking answer is not re-asked for the same contact, and the 7-day cap holds", () => {
  const answeredAt = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000);
  assert.equal(
    due({
      lastAnswer: "still_looking",
      lastAnsweredAt: answeredAt,
      lastAskSentAt: answeredAt,
      firstContactAt: new Date(answeredAt.getTime() - FILL_CHECK_AFTER_MS),
    }),
    false,
  );
  assert.equal(due({ lastAskSentAt: new Date(NOW.getTime() - FILL_CHECK_CAP_MS + 1000) }), false);
  assert.equal(
    due({
      lastAnswer: "still_looking",
      lastAnsweredAt: new Date(NOW.getTime() - FILL_CHECK_CAP_MS),
      lastAskSentAt: new Date(NOW.getTime() - FILL_CHECK_CAP_MS),
      firstContactAt: new Date(NOW.getTime() - 60 * 60 * 1000),
    }),
    false,
  );
  assert.equal(
    due({
      lastAnswer: "still_looking",
      lastAnsweredAt: new Date(NOW.getTime() - FILL_CHECK_CAP_MS),
      lastAskSentAt: new Date(NOW.getTime() - FILL_CHECK_CAP_MS),
      firstContactAt: new Date(NOW.getTime() - FILL_CHECK_AFTER_MS),
    }),
    true,
  );
});

test("one reminder is due 5 days after the first ask, and silence never archives", () => {
  const askSentAt = new Date(NOW.getTime() - FILL_CHECK_REMINDER_AFTER_MS);
  assert.equal(
    fillCheckReminderDue({
      askSentAt,
      reminderSentAt: null,
      answer: "pending",
      needOpen: true,
      now: NOW,
    }),
    true,
  );
  assert.equal(
    fillCheckReminderDue({
      askSentAt,
      reminderSentAt: NOW,
      answer: "pending",
      needOpen: true,
      now: NOW,
    }),
    false,
  );
  assert.equal(fillCheckSilenceArchives(), false);
});

test("filled-check tokens are HMAC-signed, expire, and cannot be reused for another purpose", () => {
  const token = signActionToken(
    {
      purpose: "need-filled",
      subjectId: NEED,
      actorId: "coach_1",
      recordId: CHECK,
      exp: Math.floor(NOW.getTime() / 1000) + 3600,
    },
    SECRET,
  );
  assert.ok(token);
  const ok = verifyActionToken(token, { purpose: "need-filled", now: NOW, secret: SECRET });
  assert.equal(ok.ok, true);
  const wrongPurpose = verifyActionToken(token, { purpose: "need-open", now: NOW, secret: SECRET });
  assert.equal(wrongPurpose.ok, false);
  const forged = verifyActionToken(`${token}x`, { now: NOW, secret: SECRET });
  assert.equal(forged.ok, false);
  const expired = verifyActionToken(token, {
    now: new Date(NOW.getTime() + 2 * 3600 * 1000),
    secret: SECRET,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.reason, "expired");
  const otherSecret = verifyActionToken(token, { now: NOW, secret: "another-secret-value" });
  assert.equal(otherSecret.ok, false);
});

test("filled-check emails stay free of child identifiers and tell the coach to confirm", () => {
  const copy = needFillCheckCopy({
    ageGroup: "12U",
    county: "Lake",
    filledLink: "https://player-pool.net/need-check/filled",
    openLink: "https://player-pool.net/need-check/open",
  });
  assert.match(copy.subject, /Did you fill the 12U spot/);
  assert.match(copy.text, /Yes, filled/);
  assert.match(copy.text, /No, still looking/);
  assert.match(copy.text, /Nothing changes until you press the button/);
  assert.equal(marketplaceCopyIsPrivate(copy.text), true);
  assert.doesNotMatch(copy.text, /Player #|@|town|phone/i);
  const confirm = needFilledConfirmCopy({
    ageGroup: "12U",
    undoLink: "https://player-pool.net/need-check/undo",
  });
  assert.match(confirm.text, /Undo|put it back/i);
  assert.doesNotMatch(confirm.text, /Player #/);
});

test("GET of a filled-check page does not apply the action", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/need-check/[token]/page.tsx"), "utf8");
  const load = page.slice(page.indexOf("async function NeedCheck"));
  assert.match(page, /applyFillCheckAction/);
  assert.match(page, /confirmAction/);
  assert.doesNotMatch(load, /applyFillCheckAction/);
  const cron = readFileSync(path.join(process.cwd(), "src/app/api/cron/season-expire/route.ts"), "utf8");
  assert.match(cron, /runNeedFillChecks/);
  const vercel = readFileSync(path.join(process.cwd(), "vercel.json"), "utf8");
  assert.equal((vercel.match(/"path"/g) ?? []).length, 2);
  assert.doesNotMatch(vercel, /0 \* \* \* \*/);
});
