import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const page = readFileSync(
  path.join(root, "src/app/(private)/sign-up/[[...sign-up]]/page.tsx"),
  "utf8",
);
const playerForm = readFileSync(path.join(root, "src/components/player-form.tsx"), "utf8");
const playerActions = readFileSync(
  path.join(root, "src/app/(private)/parent/player/actions.ts"),
  "utf8",
);
const accounts = readFileSync(path.join(root, "src/lib/accounts.ts"), "utf8");
const proxy = readFileSync(path.join(root, "src/proxy.ts"), "utf8");
const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
const signupSource = readFileSync(path.join(root, "src/lib/signup-source.ts"), "utf8");

test("parent sign-up keeps a short terms line and does not ask how they heard about us", () => {
  assert.doesNotMatch(page, /heard about|heardAbout|HeardAbout|pp_heard/i);
  assert.match(page, /Terms of Use/);
  assert.match(page, /Privacy Policy/);
  assert.match(page, /18 or older/);
  const formAt = page.indexOf("<SignUp");
  const coachAt = page.indexOf("<CoachAccountLink />", formAt);
  assert.ok(formAt > 0 && coachAt > formAt);
  assert.match(page, /fallbackRedirectUrl=\{destination\}/);
  assert.match(page, /safeRedirectPath\(query\.redirect_url\)/);
  assert.match(page, /parent-signup-start/);
});

test("the player form is the only place that stores how they heard about us", () => {
  assert.match(playerForm, /HeardAboutSelect/);
  assert.match(playerForm, /askHeardAbout/);
  assert.match(playerActions, /normalizeHeardAbout\(formData\.get\("heardAbout"\)\)/);
  assert.doesNotMatch(accounts, /heardAbout|pp_heard|HEARD_ABOUT/);
  assert.match(accounts, /signupSource/);
  assert.doesNotMatch(signupSource, /pp_heard|HEARD_ABOUT_COOKIE/);
  assert.match(signupSource, /HEARD_ABOUT_OPTIONS/);
});

test("link source and coach invite cookies still survive sign-up", () => {
  assert.match(proxy, /rememberSignupSource/);
  assert.match(proxy, /SIGNUP_SOURCE_COOKIE/);
  assert.match(privacy, /`pp_ref`/);
  assert.match(privacy, /`pp_coach_invite`/);
  assert.doesNotMatch(privacy, /pp_heard/);
  assert.match(privacy, /How did you hear about us/);
});
