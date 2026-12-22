import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  META_PIXEL_ENV,
  metaPixelBootstrap,
  metaPixelEnabled,
  metaPixelId,
  pixelParamsHavePii,
  sanitizePixelParams,
} from "@/lib/meta-pixel";

test("Meta Pixel stays off when the env var is unset or empty", () => {
  assert.equal(META_PIXEL_ENV, "NEXT_PUBLIC_META_PIXEL_ID");
  assert.equal(metaPixelId({}), null);
  assert.equal(metaPixelId({ NEXT_PUBLIC_META_PIXEL_ID: "" }), null);
  assert.equal(metaPixelId({ NEXT_PUBLIC_META_PIXEL_ID: "   " }), null);
  assert.equal(metaPixelEnabled({}), false);
  assert.equal(metaPixelId({ NEXT_PUBLIC_META_PIXEL_ID: "1234567890" }), "1234567890");
});

test("pixel event params keep age group, county, and state and drop child PII", () => {
  const clean = sanitizePixelParams({
    age_group: "12U",
    county: "Hamilton",
    state: "IN",
    email: "parent@example.com",
    name: "Alex",
    playerNumber: "Player #234",
    town: "Carmel",
    phone: "317-555-1212",
  });
  assert.deepEqual(clean, { age_group: "12U", county: "Hamilton", state: "IN" });
  assert.equal(pixelParamsHavePii(clean), false);
  assert.equal(pixelParamsHavePii({ email: "parent@example.com" }), true);
  assert.equal(pixelParamsHavePii({ content_name: "Player #234" }), true);
});

test("root layout loads the pixel only when a pixel id is present", () => {
  const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
  assert.match(layout, /metaPixelId\(\)/);
  assert.match(layout, /pixelId \? <MetaPixel pixelId=\{pixelId\} \/> : null/);
  const bootstrap = metaPixelBootstrap("1234567890");
  assert.match(bootstrap, /fbq\('init'/);
  assert.match(bootstrap, /PageView/);
  assert.doesNotMatch(bootstrap, /parent@example.com|Player #/);
});

test("route tracking wraps usePathname in Suspense so prerender is not blocked", () => {
  const pixel = readFileSync(path.join(process.cwd(), "src/components/meta-pixel.tsx"), "utf8");
  assert.match(pixel, /function MetaPixelRouteTracker/);
  assert.match(pixel, /usePathname\(\)/);
  assert.match(
    pixel,
    /<Suspense fallback=\{null\}>\s*<MetaPixelRouteTracker \/>\s*<\/Suspense>/,
  );
  const tracker = pixel.slice(pixel.indexOf("function MetaPixelRouteTracker"));
  const exported = pixel.slice(pixel.indexOf("export function MetaPixel"));
  assert.match(tracker, /usePathname\(\)/);
  assert.doesNotMatch(exported.slice(0, exported.indexOf("export function trackMetaEvent")), /usePathname\(\)/);
});
