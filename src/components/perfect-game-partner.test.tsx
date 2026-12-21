import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PERFECT_GAME_FEATURED_EVENTS_HREF,
  PERFECT_GAME_SHARE_COPY,
  PerfectGamePartner,
} from "@/components/perfect-game-partner";

test("the homepage badge stays factual and uses one Perfect Game Featured Events link", () => {
  const html = renderToStaticMarkup(<PerfectGamePartner />);
  for (const text of [
    PERFECT_GAME_SHARE_COPY,
    "Shared by Perfect Game with teams registered for its 2027 events",
    "pg-logo.webp",
    'alt="Perfect Game"',
    `href="${PERFECT_GAME_FEATURED_EVENTS_HREF}"`,
    'target="_blank"',
    'rel="noopener noreferrer"',
    "hero-pg-badge",
    "hero-pg-logo",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(PERFECT_GAME_FEATURED_EVENTS_HREF, "https://www.perfectgame.org/Schedule/FeaturedEvents.aspx?fid=386");
  assert.equal((html.match(/<img/g) ?? []).length, 1);
  assert.equal((html.match(/<a /g) ?? []).length, 1);
  assert.equal((html.match(/target="_blank"/g) ?? []).length, 1);
  assert.equal((html.match(/rel="noopener noreferrer"/g) ?? []).length, 1);
  assert.equal(html.includes("Shared with Perfect Game teams"), false);
  assert.equal(html.includes("Perfect Game Featured Events"), false);
  assert.equal(html.includes("Perfect Game has been sharing Player Pool"), false);
  assert.equal(/official|endorsement|proud partner/i.test(html), false);
  assert.equal(html.includes(">Partner<"), false);
  assert.equal(html.includes("List your player"), false);
  assert.equal(html.includes("List my player"), false);
  assert.equal(/\bopen needs\b/i.test(html), false);
  assert.equal(existsSync("public/images/pg-logo.webp"), true);
});

test("the homepage keeps the Perfect Game badge inside the hero only", () => {
  const page = readFileSync("src/app/(public)/page.tsx", "utf8");
  const hero = readFileSync("src/components/home-hero.tsx", "utf8");
  assert.equal(page.includes("PerfectGamePartner"), false);
  assert.equal(page.includes("perfect-game-partner"), false);
  assert.ok(hero.includes("<PerfectGamePartner />"));
  assert.equal(hero.includes("PERFECT_GAME_FACT"), false);
  assert.equal(hero.includes("hero-pg\""), false);
});
