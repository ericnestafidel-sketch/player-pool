import assert from "node:assert/strict";
import test from "node:test";
import {
  NEED_EXPIRY_REMINDER_DAYS,
  NEED_EXTEND_DAYS,
  extendAlreadyApplied,
  needExpiryReminderDue,
  planNeedExtension,
  resolveExtendTarget,
} from "@/lib/need-lifecycle";

const base = {
  closesOn: "2027-06-10",
  endsOn: "2027-06-20",
  closed: false,
  hidden: false,
  removed: false,
  remindedForClosesOn: null as string | null,
};

test("the expiry reminder is due once, 1 to 3 days before the close date", () => {
  assert.equal(NEED_EXPIRY_REMINDER_DAYS, 3);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-07" }), true);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-09" }), true);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-06" }), false);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-10" }), false);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-07", remindedForClosesOn: "2027-06-10" }), false);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-07", closed: true }), false);
  assert.equal(needExpiryReminderDue({ ...base, today: "2027-06-07", remindedForClosesOn: "2027-05-01" }), true);
});

test("extend adds 14 days and moves the end date when the event would end first", () => {
  assert.equal(NEED_EXTEND_DAYS, 14);
  assert.deepEqual(planNeedExtension({ closesOn: "2027-06-10", endsOn: "2027-06-30", today: "2027-06-01" }), {
    closesOn: "2027-06-24",
    endsOn: "2027-06-30",
  });
  assert.deepEqual(planNeedExtension({ closesOn: "2027-06-10", endsOn: "2027-06-12", today: "2027-06-01" }), {
    closesOn: "2027-06-24",
    endsOn: "2027-06-24",
  });
});

test("a closed spot reposts from today, and the emailed date does not stack another 14 days", () => {
  assert.deepEqual(planNeedExtension({ closesOn: "2027-05-01", endsOn: "2027-05-02", today: "2027-06-01" }), {
    closesOn: "2027-06-15",
    endsOn: "2027-06-15",
  });
  const target = resolveExtendTarget({
    closesOn: "2027-06-10",
    endsOn: "2027-06-20",
    today: "2027-06-01",
    requestedUntil: "2027-06-24",
  });
  assert.deepEqual(target, { closesOn: "2027-06-24", endsOn: "2027-06-24" });
  assert.equal(
    extendAlreadyApplied({
      closesOn: "2027-06-24",
      endsOn: "2027-06-24",
      manuallyClosed: false,
      targetClosesOn: target.closesOn,
      targetEndsOn: target.endsOn,
      today: "2027-06-02",
    }),
    true,
  );
  assert.equal(
    resolveExtendTarget({
      closesOn: "2027-06-10",
      endsOn: "2027-06-20",
      today: "2027-06-01",
      requestedUntil: "2028-01-01",
    }).closesOn,
    "2027-06-24",
  );
  assert.equal(
    extendAlreadyApplied({
      closesOn: "2027-06-10",
      endsOn: "2027-06-20",
      manuallyClosed: true,
      targetClosesOn: "2027-06-10",
      targetEndsOn: "2027-06-20",
      today: "2027-06-01",
    }),
    false,
  );
});
