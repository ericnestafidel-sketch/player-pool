import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  FOUNDING_COACH_LIMIT,
  isBlankedCoachAccount,
  nextFoundingNumber,
} from "@/lib/founding";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("blanked Clerk-deleted coaches are ignored when choosing the next founding number", () => {
  assert.equal(
    isBlankedCoachAccount({
      userId: "user_live",
      fullName: "Casey Coach",
      email: "casey@example.com",
    }),
    false,
  );
  assert.equal(
    isBlankedCoachAccount({
      userId: "user_gone",
      fullName: "Deleted account",
      email: "casey@example.com",
    }),
    true,
  );
  assert.equal(
    isBlankedCoachAccount({
      userId: "user_gone",
      fullName: "Casey Coach",
      email: "deleted-user_gone@deleted.invalid",
    }),
    true,
  );

  // Live coaches top out at #11. A blanked leftover holding #12 is ignored.
  assert.equal(nextFoundingNumber({ liveFoundingCount: 11, liveMaxFoundingNumber: 11 }), 12);
  assert.equal(nextFoundingNumber({ liveFoundingCount: 0, liveMaxFoundingNumber: 0 }), 1);
  assert.equal(
    nextFoundingNumber({ liveFoundingCount: FOUNDING_COACH_LIMIT, liveMaxFoundingNumber: 30 }),
    null,
  );
});

test("approval and founding-badge assignment use live coaches only and do not renumber real coaches", () => {
  const accounts = read("src/lib/accounts.ts");
  const assign = read("src/lib/founding-assign.ts");
  assert.match(accounts, /assignNextFoundingNumber/);
  assert.doesNotMatch(accounts, /max\(\$\{coaches\.foundingNumber\}\)/);
  assert.match(assign, /releaseBlankedFoundingNumbers/);
  assert.match(assign, /full_name = 'Deleted account'/);
  assert.match(assign, /deleted-' \|\| c\.user_id \|\| '@deleted.invalid'/);
  assert.match(assign, /liveFoundingCount/);
  assert.match(assign, /liveMaxFoundingNumber/);
  assert.doesNotMatch(assign, /founding_number = founding_number/);
  assert.doesNotMatch(assign, /set founding_number = founding_number -/);
});

test("Clerk deletion frees a blanked coach founding number without touching other coaches", () => {
  const removal = read("src/lib/account-removal.ts");
  assert.match(removal, /foundingCoach: false/);
  assert.match(removal, /foundingNumber: null/);
});
