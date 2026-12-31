import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RequestMetroPanel } from "@/components/request-metro";
import { METRO_BLOCK_LABEL, METRO_INTRO, METRO_THRESHOLD_COPY } from "@/lib/metro-request";

test("the public capture shows exact copy, counts only, and no child fields", () => {
  const html = renderToStaticMarkup(
    <RequestMetroPanel
      counts={[{ metro: "Nashville, TN", coaches: 3, parents: 7 }]}
      status={null}
    />,
  );
  assert.ok(html.includes(METRO_BLOCK_LABEL));
  assert.ok(html.includes(METRO_INTRO));
  assert.ok(html.includes(METRO_THRESHOLD_COPY));
  assert.ok(html.includes('id="request-metro"'));
  assert.ok(html.includes("Nashville, TN"));
  assert.ok(html.includes("3 coaches"));
  assert.ok(html.includes("7 parents"));
  assert.ok(html.includes('name="email"'));
  assert.ok(html.includes('name="metro"'));
  assert.ok(html.includes('name="role"'));
  assert.ok(html.includes('value="coach"'));
  assert.ok(html.includes('value="parent"'));
  assert.doesNotMatch(html, /kid name|child.?name|birth year|player age|age group/i);
  assert.doesNotMatch(html, /@example\.com|pat@/);
  assert.match(html, /does not create an account/i);
  assert.doesNotMatch(html, /sign up/i);
});

test("a successful submit shows the confirmation and still hides emails", () => {
  const html = renderToStaticMarkup(
    <RequestMetroPanel
      counts={[{ metro: "Louisville, KY", coaches: 1, parents: 0 }]}
      status="sent"
    />,
  );
  assert.ok(html.includes("You&#x27;re on the list. This did not create an account."));
  assert.ok(html.includes("No account was created."));
  assert.doesNotMatch(html, /@example\.com|pat@/);
});

test("placement stays off the hero and coaches page, and stays on the footer and board", () => {
  const hero = readFileSync(path.join(process.cwd(), "src/components/home-hero.tsx"), "utf8");
  const home = readFileSync(path.join(process.cwd(), "src/app/(public)/page.tsx"), "utf8");
  const footer = readFileSync(path.join(process.cwd(), "src/components/footer.tsx"), "utf8");
  const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
  const board = readFileSync(path.join(process.cwd(), "src/app/(private)/board/page.tsx"), "utf8");
  const coaches = readFileSync(path.join(process.cwd(), "src/app/(public)/coaches/page.tsx"), "utf8");
  assert.doesNotMatch(hero, /Request your metro|request-metro/);
  assert.doesNotMatch(home, /RequestMetroSection/);
  assert.match(footer, /\/request-metro/);
  assert.match(layout, /RequestMetroSection/);
  assert.doesNotMatch(layout, /anchor=\{false\}/);
  assert.match(layout, /request-metro-footer-heading/);
  assert.match(layout, /statusFromQuery/);
  const section = readFileSync(path.join(process.cwd(), "src/components/request-metro.tsx"), "utf8");
  assert.ok(section.indexOf("await connection()") < section.indexOf("loadPublicMetroCounts()"));
  assert.match(board, /RequestMetroSection/);
  assert.match(board, /request-metro-below/);
  assert.doesNotMatch(coaches, /RequestMetroSection/);
  assert.match(coaches, /\/request-metro/);
  assert.match(hero, /Need a player\? Need a team\? Player Pool/);
});
