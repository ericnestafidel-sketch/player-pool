import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CLIENT_FUNNEL_EVENTS, isClientFunnelEvent } from "@/lib/funnel-client";
import { FUNNEL_EVENTS } from "@/lib/funnel";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("board sticky CTA clicks are an anonymous client funnel event", () => {
  assert.equal(isClientFunnelEvent("board_sticky_cta_click"), true);
  assert.ok(CLIENT_FUNNEL_EVENTS.includes("board_sticky_cta_click"));
  assert.ok((FUNNEL_EVENTS as readonly string[]).includes("board_sticky_cta_click"));
  const cta = read("src/components/board-sticky-cta.tsx");
  const admin = read("src/app/(private)/admin/funnel/page.tsx");
  const store = read("src/lib/funnel-store.ts");
  const privacy = read("src/content/legal/privacy.md");
  assert.match(cta, /postFunnelBeacon\("parent", "board_sticky_cta_click"\)/);
  assert.doesNotMatch(cta, /markFunnelStep/);
  assert.match(admin, /Board sticky List your player clicks/);
  assert.match(store, /countBoardStickyCtaClicks/);
  assert.match(privacy, /List your player/);
  assert.match(privacy, /no child's name/);
});
