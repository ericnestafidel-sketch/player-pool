import assert from "node:assert/strict";
import test from "node:test";
import { NEARBY_MILES } from "@/lib/county-distance";
import {
  ALERTS_FROM_EMAIL,
  COACH_APPLICATION_RECEIVED_SUBJECT,
  COACH_DECLINED_SUBJECT,
  COACH_INFO_REQUEST_SUBJECT,
  NEED_EXPIRY_REMINDER_SUBJECT,
  NEED_POSTED_SUBJECT,
  coachApplicationReceivedCopy,
  coachDeclinedCopy,
  coachInfoRequestCopy,
  needExpiryReminderCopy,
  needPostedCopy,
} from "@/lib/alerts-mail";

const support = "coachericllc@gmail.com";

function assertTeamEmail(text: string) {
  assert.match(text, /The Player Pool team$/);
  assert.doesNotMatch(text, /\bEric\b|O'Hair/);
  assert.doesNotMatch(text, /\d{2,5}\s+[A-Z][a-z]+\s+(Street|St|Road|Rd|Ave|Avenue)\b/);
}

test("coach application confirmation says we received it and review is by hand", () => {
  const { subject, text } = coachApplicationReceivedCopy({ fullName: "Sam Rivera", support });
  assert.equal(subject, COACH_APPLICATION_RECEIVED_SUBJECT);
  assert.match(text, /^Hi Sam,/);
  assert.match(text, /We received your coach application/);
  assert.match(text, /done by hand/);
  assert.match(text, /24–48 hours/);
  assert.match(text, /either way once it's reviewed/);
  assert.ok(text.includes(support));
  assertTeamEmail(text);
});

test("declined and needs-more-info emails tell the coach how to respond", () => {
  const declined = coachDeclinedCopy({ fullName: "Sam Rivera", support, reason: "The roster link did not open." });
  assert.equal(declined.subject, COACH_DECLINED_SUBJECT);
  assert.match(declined.text, /couldn't approve it right now/);
  assert.match(declined.text, /The roster link did not open/);
  assert.ok(declined.text.includes(support));
  assertTeamEmail(declined.text);
  assert.doesNotMatch(coachDeclinedCopy({ fullName: "Sam Rivera", support }).text, /Note from review/);

  const pending = "https://player-pool.net/coach/pending";
  const info = coachInfoRequestCopy({
    fullName: "Sam Rivera",
    note: "Please send a league listing.",
    pendingLink: pending,
    support,
  });
  assert.equal(info.subject, COACH_INFO_REQUEST_SUBJECT);
  assert.match(info.text, /Please send a league listing/);
  assert.ok(info.text.includes(pending));
  assert.ok(info.text.includes(support));
  assertTeamEmail(info.text);
});

test("Need posted and expiry emails name the spot, the close date, and the one-click extend link", () => {
  const posted = needPostedCopy({
    title: "12U · Pitcher",
    link: "https://player-pool.net/board/11111111-1111-4111-8111-111111111111",
    closesOnLabel: "June 10, 2027",
  });
  assert.equal(posted.subject, NEED_POSTED_SUBJECT);
  assert.match(posted.text, /live on the Coach Needs Board/);
  assert.match(posted.text, /12U · Pitcher/);
  assert.match(posted.text, /June 10, 2027/);
  assert.match(
    posted.text,
    new RegExp(
      `within about ${NEARBY_MILES} miles matches this Need on age group and position, and on skill level when this Need lists one`,
    ),
  );
  assertTeamEmail(posted.text);

  const extend = "https://player-pool.net/board/11111111-1111-4111-8111-111111111111/extend/2027-06-24";
  const reminder = needExpiryReminderCopy({
    title: "12U · Pitcher",
    closesOnLabel: "June 10, 2027",
    extendLink: extend,
    needLink: "https://player-pool.net/board/11111111-1111-4111-8111-111111111111",
  });
  assert.equal(reminder.subject, NEED_EXPIRY_REMINDER_SUBJECT);
  assert.match(reminder.text, /Still need players\? Extend your spot by 14 days in one click:/);
  assert.ok(reminder.text.includes(extend));
  assertTeamEmail(reminder.text);
  assert.match(ALERTS_FROM_EMAIL, /alerts@player-pool\.net/);
});
