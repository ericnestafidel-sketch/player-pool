import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PERFECT_GAME_FEATURED_EVENTS_HREF,
  PerfectGamePartner,
} from "@/components/perfect-game-partner";

test("the homepage note stays understated and links to Perfect Game Featured Events", () => {
  const html = renderToStaticMarkup(<PerfectGamePartner />);
  for (const text of [
    "Shared with Perfect Game teams",
    "Perfect Game Featured Events",
    "pg-logo.webp",
    'alt="Perfect Game"',
    `href="${PERFECT_GAME_FEATURED_EVENTS_HREF}"`,
    'target="_blank"',
    'rel="noopener noreferrer"',
    "pg-partner-card",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(PERFECT_GAME_FEATURED_EVENTS_HREF, "https://www.perfectgame.org/Schedule/FeaturedEvents.aspx?fid=386");
  assert.equal((html.match(/<img/g) ?? []).length, 1);
  assert.equal((html.match(/target="_blank"/g) ?? []).length, 2);
  assert.equal((html.match(/rel="noopener noreferrer"/g) ?? []).length, 2);
  assert.equal(/official|endorsement|proud partner/i.test(html), false);
  assert.equal(html.includes(">Partner<"), false);
  assert.equal(html.includes("List your player"), false);
  assert.equal(html.includes("List my player"), false);
  assert.equal(/\bopen needs\b/i.test(html), false);
  assert.equal(existsSync("public/images/pg-logo.webp"), true);
});
