import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteFooter } from "@/components/footer";

test("the footer shows the Player Pool slogan and keeps the existing links", () => {
  const html = renderToStaticMarkup(<SiteFooter />);
  assert.ok(html.includes("Need a player? Need a team? Player Pool&#x27;s got you."));
  for (const text of [
    "Player Pool · Indiana, Illinois, and Ohio",
    'href="/coaches"',
    'href="/pricing"',
    'href="/privacy"',
    'href="/terms"',
    'href="/contact"',
    'href="/request-metro"',
    "Outside IN, IL, or OH? Request your area",
    "© 2026 Player Pool",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(/\bEric\b/.test(html), false);
  assert.equal(html.includes("Coach Eric LLC"), false);
  assert.equal(html.includes("List your player"), false);
});
