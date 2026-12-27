import assert from "node:assert/strict";
import test from "node:test";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { breadcrumbsFor, breadcrumbJsonLd, faqPageJsonLd, jsonLdScript, PUBLIC_PATHS, publicMetadata, siteJsonLd } from "@/lib/seo";

test("public SEO routes stay off private player and account paths", () => {
  const previous = process.env.APP_URL;
  delete process.env.APP_URL;
  const rules = robots();
  const rule = Array.isArray(rules.rules) ? rules.rules[0] : rules.rules;
  assert.deepEqual(rule?.allow, [...PUBLIC_PATHS]);
  const blocked = rule?.disallow;
  assert.ok(Array.isArray(blocked));
  for (const path of ["/admin", "/parent", "/coach/", "/api", "/sign-in", "/sign-up", "/verify-email", "/players", "/continue"]) {
    assert.ok(blocked.includes(path), path);
  }
  assert.equal(blocked.includes("/board"), false);
  assert.equal(blocked.includes("/coach"), false);
  assert.ok(rule?.allow?.includes("/coaches"));
  assert.ok(rule?.allow?.includes("/board"));
  assert.ok(rule?.allow?.includes("/chicago-12u"));
  assert.ok(rule?.allow?.includes("/cincinnati-12u"));
  assert.equal(rules.sitemap, "https://player-pool.net/sitemap.xml");

  const entries = sitemap();
  const urls = entries.map((entry) => entry.url);
  assert.deepEqual(urls, [
    "https://player-pool.net",
    "https://player-pool.net/pricing",
    "https://player-pool.net/coaches",
    "https://player-pool.net/coaches/how-approval-works",
    "https://player-pool.net/board",
    "https://player-pool.net/request-metro",
    "https://player-pool.net/indianapolis-12u",
    "https://player-pool.net/chicago-12u",
    "https://player-pool.net/cincinnati-12u",
    "https://player-pool.net/guest-players",
    "https://player-pool.net/pickup/cooperstown-july14",
    "https://player-pool.net/privacy",
    "https://player-pool.net/terms",
    "https://player-pool.net/conduct",
    "https://player-pool.net/contact",
  ]);
  assert.equal(urls.some((url) => url.includes("/players") || url.includes("/parent")), false);
  for (const entry of entries) assert.ok(entry.lastModified, entry.url);
  const board = entries.find((entry) => entry.url.endsWith("/board"));
  assert.equal(board?.changeFrequency, "daily");
  assert.equal(board?.priority, 0.9);
  if (previous === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = previous;
});

test("publicMetadata includes default Open Graph and Twitter images", () => {
  const meta = publicMetadata({
    title: "Contact",
    description: "Email Coach Eric LLC dba Player Pool, or send a note with the contact form.",
    path: "/contact",
  });
  const ogImages = meta.openGraph?.images;
  const list = Array.isArray(ogImages) ? ogImages : ogImages ? [ogImages] : [];
  const urls = list.map((image) => (typeof image === "string" ? image : "url" in image ? String(image.url) : ""));
  assert.ok(urls.some((url) => url.includes("opengraph-image")));
  const twitterImages = meta.twitter && "images" in meta.twitter ? meta.twitter.images : undefined;
  const twitterList = Array.isArray(twitterImages) ? twitterImages : twitterImages ? [twitterImages] : [];
  const twitterUrls = twitterList.map((image) => (typeof image === "string" ? image : String(image)));
  assert.ok(twitterUrls.some((url) => url.includes("twitter-image")));
});

test("organization JSON-LD has no address or phone", () => {
  const encoded = JSON.stringify(siteJsonLd("https://player-pool.net"));
  assert.match(encoded, /Coach Eric LLC/);
  assert.match(encoded, /Player Pool/);
  assert.match(encoded, /Indiana, Illinois, and Ohio/);
  for (const key of ["address", "streetAddress", "telephone", "phone", "email", "postalCode"]) {
    assert.equal(encoded.toLowerCase().includes(`"${key.toLowerCase()}"`), false);
  }
});

test("subpages have a breadcrumb and FAQ JSON-LD is only the visible Q&A", () => {
  assert.equal(breadcrumbsFor("/board").at(-1)?.name, "Coach Needs Board");
  assert.equal(breadcrumbsFor("/chicago-12u").length, 2);
  const ld = breadcrumbJsonLd(breadcrumbsFor("/cincinnati-12u"), "https://player-pool.net");
  assert.equal(ld["@type"], "BreadcrumbList");
  assert.equal(ld.itemListElement[1]?.item, "https://player-pool.net/cincinnati-12u");
  const faq = faqPageJsonLd([{ question: "Q?", answer: "A <b>ok</b>" }]);
  assert.equal(faq["@type"], "FAQPage");
  assert.equal(faq.mainEntity[0]?.acceptedAnswer.text, "A <b>ok</b>");
  assert.ok(!jsonLdScript(faq).includes("<"));
});
