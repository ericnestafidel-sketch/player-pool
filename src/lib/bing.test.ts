import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import sitemap from "@/app/sitemap";
import { BING_SITE_VERIFICATION_ENV, bingSiteVerification, bingVerificationMetadata } from "@/lib/bing";
import { PUBLIC_PATHS } from "@/lib/seo";

test("Bing verification meta is omitted until the env value is a safe token", () => {
  assert.equal(bingSiteVerification({}), null);
  assert.equal(bingVerificationMetadata({}), undefined);
  assert.equal(bingSiteVerification({ BING_SITE_VERIFICATION: "bad value" }), null);
  assert.equal(bingSiteVerification({ BING_SITE_VERIFICATION: "  ABC123xyz  " }), "ABC123xyz");
  assert.deepEqual(bingVerificationMetadata({ BING_SITE_VERIFICATION: "ABC123xyz" }), {
    other: { "msvalidate.01": "ABC123xyz" },
  });
  assert.equal(BING_SITE_VERIFICATION_ENV, "BING_SITE_VERIFICATION");
});

test("the sitemap lists every public indexable page and no private page", () => {
  const previous = process.env.APP_URL;
  delete process.env.APP_URL;
  const urls = sitemap().map((entry) => entry.url.replace("https://player-pool.net", "") || "/");
  const normalized = urls.map((url) => (url === "" ? "/" : url));
  assert.deepEqual(normalized, [...PUBLIC_PATHS]);
  for (const blocked of ["/players", "/parent", "/admin", "/sign-up", "/coach/apply", "/gift"]) {
    assert.equal(normalized.some((url) => url.startsWith(blocked)), false, blocked);
  }
  const publicDir = path.join(process.cwd(), "src/app/(public)");
  const indexable = publicPagePaths(publicDir).filter((page) => {
    const source = readFileSync(path.join(publicDir, page), "utf8");
    return !source.includes("index: false");
  });
  for (const page of indexable) {
    const route = `/${page.replace(/\/page\.tsx$/, "").replace(/^page\.tsx$/, "")}`;
    assert.ok(PUBLIC_PATHS.includes(route as (typeof PUBLIC_PATHS)[number]), route);
  }
  if (previous === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = previous;
});

function publicPagePaths(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith("[")) continue;
    const full = path.join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(full).isDirectory()) found.push(...publicPagePaths(full, rel));
    else if (entry === "page.tsx") found.push(rel);
  }
  return found;
}
