import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { PlayerSignupCallToAction } from "@/components/player-signup-gate";
import { SiteHeaderFrame } from "@/components/site-header-frame";

const css = readFileSync("src/app/globals.css", "utf8");
const headerSource = readFileSync("src/components/site-header.tsx", "utf8");

test("the mobile menu keeps signed-in links inside the nav", () => {
  const html = renderToStaticMarkup(
    <SiteHeaderFrame>
      <Link href="/#how">How it works</Link>
      <Link href="/board">Coach Needs Board</Link>
      <Link href="/admin">Admin</Link>
      <Link href="/parent">Parent view</Link>
      <Link href="/coach/search">Coach search preview</Link>
      <span className="nav-user">Account</span>
    </SiteHeaderFrame>,
  );
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /class="nav-toggle"/);
  assert.match(html, /Open menu/);
  assert.match(html, /aria-label="Primary"/);
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  for (const label of ["How it works", "Coach Needs Board", "Admin", "Parent view", "Coach search preview", "Account"]) {
    assert.ok(nav.includes(label), label);
  }
  assert.equal(html.includes('class="nav-backdrop"'), false);
  assert.equal(html.includes("nav-open"), false);
});

test("the header still renders every signed-out and signed-in destination", () => {
  for (const label of [
    "How it works",
    "Safety",
    "Pricing",
    "TournamentLinks",
    "Coaches: request access",
    "Coach Needs Board",
    "Sign in",
    "nav-signin",
    "nav-auth",
    "List a player",
    "Your players",
    "Messages",
    "Search",
    "Team card",
    "Request status",
    "AdminNav",
    "UserButton",
    "SiteHeaderFrame",
  ]) {
    assert.ok(headerSource.includes(label), label);
  }
});

test("signed-out header auth controls are styled as high-contrast buttons", () => {
  assert.match(headerSource, /className="nav-signin"/);
  assert.match(css, /\.site-header nav a\.nav-signin\{[^}]*border:2px solid var\(--white\)/);
  assert.match(css, /\.site-header nav a\.nav-signup\{[^}]*background:var\(--gold\)/);
  assert.match(css, /\.site-header nav \.nav-auth\{[^}]*display:inline-flex/);
  assert.match(css, /@media\(max-width:800px\)\{[\s\S]*\.site-header nav a\.nav-signin,\.site-header nav a\.nav-signup/);
  const html = renderToStaticMarkup(
    <PlayerSignupCallToAction href="/sign-up?redirect_url=%2Fparent%2Fplayer%2Fnew" status="open" tone="nav">
      List a player
    </PlayerSignupCallToAction>,
  );
  assert.match(html, /class="nav-signup"/);
  assert.match(html, /href="\/sign-up\?redirect_url=%2Fparent%2Fplayer%2Fnew"/);
  assert.match(html, /List a player/);
});

test("phone layout wraps the homepage links and does not hide overflow on the page", () => {
  assert.match(css, /\.seo-links\{[^}]*flex-wrap:wrap/);
  assert.doesNotMatch(css, /\.seo-links a\{[^}]*nowrap/);
  assert.match(css, /\.nav-toggle\{display:none/);
  assert.match(css, /@media\(max-width:800px\)\{[\s\S]*\.nav-toggle\{display:inline-flex/);
  assert.match(css, /\.site-header\.nav-open nav\{display:flex/);
  assert.match(css, /\.site-header nav\{display:none;/);
  assert.doesNotMatch(css, /(?:^|\n)(?:html|body)\{[^}]*overflow-x:\s*hidden/);
  assert.doesNotMatch(css, /(?:^|\n)(?:html|body)\{[^}]*overflow:\s*hidden/);
});
