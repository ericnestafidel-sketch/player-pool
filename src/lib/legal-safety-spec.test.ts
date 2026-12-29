import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { COACH_APPROVAL_WORDING, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";
import { LEGAL_VERSION } from "@/lib/legal";
import { AFFILIATE_DISCLOSURE, LISTED_BY_NUMBER, SAFETY_REPORT_COPY, VIDEO_IDENTIFY_WARNING } from "@/lib/safety-copy";

const root = process.cwd();
const privacy = readFileSync(path.join(root, "src/content/legal/privacy.md"), "utf8");
const terms = readFileSync(path.join(root, "src/content/legal/terms.md"), "utf8");
const conduct = readFileSync(path.join(root, "src/content/legal/conduct.md"), "utf8");

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("coach approval wording is the same on every required surface", () => {
  const surfaces = [
    "src/app/(public)/indianapolis-12u/page.tsx",
    "src/components/city-12u-page.tsx",
    "src/app/(private)/sign-up/[[...sign-up]]/page.tsx",
    "src/app/(public)/coaches/page.tsx",
    "src/app/(public)/coaches/how-approval-works/page.tsx",
    "src/lib/home-faq.ts",
    "src/lib/indy-12u.ts",
    "src/lib/city-12u.ts",
    "src/content/legal/privacy.md",
    "src/content/legal/terms.md",
  ];
  for (const file of surfaces) {
    const text = read(file);
    assert.ok(text.includes(COACH_APPROVAL_WORDING) || text.includes("COACH_APPROVAL_WORDING"), file);
  }
  assert.ok(read("src/app/(public)/coaches/page.tsx").includes("FOUNDING_COACH_NOTE"));
  assert.ok(read("src/app/(public)/indianapolis-12u/page.tsx").includes("FOUNDING_COACH_NOTE"));
  assert.ok(read("src/components/city-12u-page.tsx").includes("FOUNDING_COACH_NOTE"));
  assert.ok(read("src/lib/home-faq.ts").includes(FOUNDING_COACH_NOTE));
  assert.equal(FOUNDING_COACH_NOTE, "Founding Coach is an early label only, not a safety check.");
  assert.doesNotMatch(read("src/app/(public)/coaches/page.tsx"), /checked they're a real coach/);
});

test("legal pages match the shipped safety, pixel, pricing, and sharing rules", () => {
  assert.equal(LEGAL_VERSION, "2026-12-29");
  for (const doc of [privacy, terms, conduct]) {
    assert.match(doc, /1-800-800-5556/);
    assert.match(doc, /1-800-252-2873/);
    assert.match(doc, /1-855-642-4453/);
    assert.match(doc, /Childhelp/);
    assert.match(doc, /without waiting for Player Pool/);
    assert.doesNotMatch(doc, /lawyer reviewed|attorney reviewed|reviewed by counsel/i);
    assert.doesNotMatch(doc, /coaching staff|team-staff sharing|share with (your|their) staff/i);
  }
  assert.match(privacy, /listed by number/);
  assert.match(privacy, /not anonymous/);
  assert.match(privacy, /including a draft/);
  assert.match(privacy, /signed-out public marketing pages only/);
  assert.match(privacy, /do not send player age group, county, or state to Meta/);
  assert.match(privacy, /Coach approval log \(admins only\)/);
  assert.match(privacy, /not a background check/);
  assert.match(terms, /\*\*Last updated December 29, 2026\*\*/);
  assert.match(terms, /## 13\. Your responsibility for activities off the site/);
  assert.match(
    terms,
    /A Coach, or that Coach's team or organization, is solely responsible for maintaining appropriate insurance coverage, such as general liability and\/or team or participant accident insurance, for any tryouts, practices, games, or other activities arranged after connecting through Player Pool\. Player Pool doesn't provide, verify, or guarantee any Coach's or team's insurance coverage\./,
  );
  assert.doesNotMatch(terms, /Player Pool (verifies|audits|checks) (a |any )?(Coach|coach|team).*insurance/i);
  assert.match(terms, /\*\*Effective December 24, 2026\*\*/);
  assert.match(terms, /Eric O'Hair/);
  assert.match(terms, /52 E Main St Ste 3 #2172, Danville, IN 46122/);
  assert.match(terms, /\[DMCA AGENT PHONE\]/);
  assert.match(terms, /52 E Main St Ste 3 #2172, Danville, IN 46122/);
  assert.match(terms, /including a draft, you confirm you are 18 or older/);
  assert.match(terms, /including with a Coach's own staff/);
  assert.match(terms, /Each staff member needs their own approved account/);
  assert.match(terms, /Lawful safety reports and evidence preservation are excepted/);
  assert.match(terms, /immediately suspends the Coach's access/);
  assert.match(terms, /does not automatically suspend a coach/);
  assert.match(terms, /\$25 per player/);
  assert.match(terms, /\$60 per player/);
  assert.match(terms, /12 months from activation/);
  assert.match(terms, /earlier of 15 days after payment or listing end/);
  assert.match(terms, /Coach views, pausing, and deleting do not affect this/);
  assert.match(terms, /once per new account/);
  assert.match(terms, /Player Pool pays me for qualifying sign-ups through this link/);
  assert.match(terms, /one-time gift link/);
  assert.match(terms, /do not expire while the program runs/);
  assert.match(conduct, /including with my own team's staff/);
  assert.equal(AFFILIATE_DISCLOSURE, "Player Pool pays me for qualifying sign-ups through this link.");
  assert.match(LISTED_BY_NUMBER, /listed by number/);
  assert.match(VIDEO_IDENTIFY_WARNING, /can identify the child/);
  assert.match(SAFETY_REPORT_COPY, /1-800-800-5556/);
});

test("public pages no longer call listings anonymous", () => {
  assert.doesNotMatch(read("src/components/night-board.tsx"), /Anonymous Player/);
  assert.match(read("src/components/night-board.tsx"), /Listed by number/);
  assert.match(read("src/app/(public)/page.tsx"), /listed by number/);
});
