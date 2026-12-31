import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");

test("privacy and terms list the new coach and Need emails and the 14-day extend", () => {
  for (const doc of [privacy, terms]) {
    assert.match(doc, /alerts@player-pool\.net/);
    assert.match(doc, /24–48 hours/);
    assert.match(doc, /either way/);
    assert.match(doc, /couldn't approve|can't approve/);
    assert.match(doc, /\/board\/new|first open spot/);
    assert.match(doc, /14 days/);
    assert.match(doc, /close date/);
    assert.match(doc, /a few days before/);
    assert.doesNotMatch(doc.replace(/Coach Eric LLC/g, "").replace(/The designated DMCA agent is Eric O'Hair\./g, ""), /\bEric\b|O'Hair/);
  }
  assert.match(privacy, /Coach application received/);
  assert.match(privacy, /Coach application declined/);
  assert.match(privacy, /Coach needs more information/);
  assert.match(privacy, /\/coach\/pending/);
  assert.match(privacy, /Need posted/);
  assert.match(privacy, /Need closing soon/);
  assert.match(privacy, /once for each close date/);
  assert.match(privacy, /profile is live for approved Coaches/);
  assert.match(terms, /repost a closed Need for 14 days/);
  assert.match(terms, /does not add another 14 days/);
});

test("coach entry points go to account creation, and the application page does not loop backward", () => {
  const coaches = readFileSync(path.join(root, "src/app/(public)/coaches/page.tsx"), "utf8");
  const how = readFileSync(path.join(root, "src/app/(public)/coaches/how-approval-works/page.tsx"), "utf8");
  const signUp = readFileSync(path.join(root, "src/app/(private)/coach/apply/[[...apply]]/page.tsx"), "utf8");
  const signIn = readFileSync(path.join(root, "src/app/(private)/sign-in/[[...sign-in]]/page.tsx"), "utf8");
  const signup = readFileSync(path.join(root, "src/app/(private)/coach/signup/page.tsx"), "utf8");
  const signUpRedirect = readFileSync(path.join(root, "src/app/(private)/coach/sign-up/[[...sign-up]]/page.tsx"), "utf8");
  const admin = readFileSync(path.join(root, "src/app/(private)/admin/page.tsx"), "utf8");
  assert.match(coaches, /CoachesSignupCtas/);
  const coachesCtas = readFileSync(path.join(root, "src/components/coaches-signup-ctas.tsx"), "utf8");
  assert.match(coachesCtas, /Create free coach account/);
  assert.match(coachesCtas, /COACH_APPLY_PATH/);
  assert.doesNotMatch(coaches, /href="\/coach\/signup"/);
  assert.doesNotMatch(coaches, /href="\/coach\/sign-up"/);
  assert.match(how, /href="\/coach\/apply"/);
  assert.doesNotMatch(signUp, /Back to requirements/);
  assert.match(signUp, /Create a coach account/);
  assert.match(signUp, /CoachSignupAccount/);
  assert.match(signUp, /applyPath=\{applyPath\}/);
  assert.match(signUp, /"\/coach\/apply"/);
  assert.doesNotMatch(signUp, /<SignUp/);
  assert.match(signUpRedirect, /\/coach\/apply/);
  assert.match(signIn, /href="\/coach\/apply"/);
  assert.match(signIn, /Parents and coaches sign in here/);
  assert.match(signup, /coachApplyHref/);
  assert.match(signup, /\/coach\/apply/);
  assert.doesNotMatch(admin, /not emailed yet/);
  assert.match(admin, /emailed to the coach/);
});
