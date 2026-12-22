import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ParentDraftScreen1Form } from "@/components/parent-draft-screen1";

const root = process.cwd();
const liveSignup = readFileSync(path.join(root, "src/app/(private)/sign-up/[[...sign-up]]/page.tsx"), "utf8");
const previewPage = readFileSync(path.join(root, "src/app/(private)/sign-up/draft-preview/page.tsx"), "utf8");

test("Screen 1 preview renders the form first with no identity fields or sample card", () => {
  const html = renderToStaticMarkup(<ParentDraftScreen1Form openNeeds={19} />);
  for (const text of [
    "19 teams need players",
    "List your player free. No name or contact info is ever shown — coaches see a Player #.",
    "Step 1 of 3 · Free · No card",
    "Age group",
    "8U",
    "17U",
    "Indiana",
    "Illinois",
    "Ohio",
    "County",
    "Primary position",
    "Also plays",
    "Skip",
    "Roster spot",
    "Fill in on weekends",
    "Both",
    "Not sure",
    "See my player&#x27;s card →",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.includes("Sample profile"), false);
  assert.equal(html.includes("Save my place"), false);
  assert.equal(/\b(email|password|phone|photo|child.?name)\b/i.test(html), false);
  assert.equal(/>\s*sub\s*</i.test(html), false);
  assert.equal(/pickup\/sub/i.test(html), false);
  const formAt = html.indexOf("draft-preview-form");
  const headlineAt = html.indexOf("19 teams need players");
  assert.ok(headlineAt >= 0 && formAt > headlineAt);
});

test("the preview route stays off the live Clerk sign-up page", () => {
  assert.match(previewPage, /countOpenNeeds/);
  assert.match(previewPage, /ParentDraftScreen1Form/);
  assert.match(previewPage, /index: false/);
  assert.match(liveSignup, /<SignUp/);
  assert.match(liveSignup, /SignupStepOne/);
  assert.doesNotMatch(liveSignup, /ParentDraftScreen1Form|draft-preview/);
});
