import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  META_PIXEL_ENV,
  isMetaPixelMarketingPath,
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

test("the pixel loads only on signed-out marketing paths", () => {
  for (const pathName of ["/", "/pricing", "/coaches", "/indianapolis-12u", "/chicago-12u", "/cincinnati-12u", "/guest-players"]) {
    assert.equal(isMetaPixelMarketingPath(pathName), true, pathName);
  }
  for (const pathName of [
    "/sign-up",
    "/sign-in",
    "/parent",
    "/parent/player/abc",
    "/players/abc",
    "/coach/search",
    "/coach/messages",
    "/board",
    "/board/abc",
    "/contact",
    "/request-metro",
    "/admin",
    "/privacy",
    "/terms",
    "/conduct",
  ]) {
    assert.equal(isMetaPixelMarketingPath(pathName), false, pathName);
  }
});

test("pixel event params send nothing, including age group, county, and state", () => {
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
  assert.deepEqual(clean, {});
  assert.equal(pixelParamsHavePii(clean), false);
  assert.equal(pixelParamsHavePii({ email: "parent@example.com" }), true);
  assert.equal(pixelParamsHavePii({ content_name: "Player #234" }), true);
  assert.equal(pixelParamsHavePii({ age_group: "12U" }), true);
  assert.equal(pixelParamsHavePii({ metro: "Nashville, TN" }), true);
  assert.equal(pixelParamsHavePii({ email: "waitlist@example.com" }), true);
});

test("root layout loads the pixel only when a pixel id is present", () => {
  const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
  assert.match(layout, /MetaPixelGate/);
  const bootstrap = metaPixelBootstrap("1234567890");
  assert.match(bootstrap, /fbq\('init'/);
  assert.match(bootstrap, /PageView/);
  assert.doesNotMatch(bootstrap, /parent@example.com|Player #/);
});

test("route tracking wraps usePathname in Suspense so prerender is not blocked", () => {
  const pixel = readFileSync(path.join(process.cwd(), "src/components/meta-pixel.tsx"), "utf8");
  const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
  assert.match(pixel, /function MetaPixelRouteTracker/);
  assert.match(pixel, /usePathname\(\)/);
  assert.match(
    pixel,
    /<Suspense fallback=\{null\}>\s*<MetaPixelRouteTracker \/>\s*<\/Suspense>/,
  );
  assert.match(layout, /<Suspense fallback=\{null\}>\s*<MetaPixelGate \/>\s*<\/Suspense>/);
  assert.match(pixel, /export function trackMetaEvent/);
  assert.match(pixel, /void kind;/);
  assert.match(pixel, /export function PixelEvent/);
  assert.match(pixel, /return null;/);
});
