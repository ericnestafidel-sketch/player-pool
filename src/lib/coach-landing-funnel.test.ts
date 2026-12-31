import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CLIENT_FUNNEL_EVENTS, isClientFunnelEvent } from "@/lib/funnel-client";
import { summarizeCoachLoopFunnel } from "@/lib/funnel-store";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

test("coach landing events use the same names the admin funnel counts", () => {
  assert.equal(isClientFunnelEvent("coaches_view"), true);
  assert.equal(isClientFunnelEvent("coaches_cta_click"), true);
  assert.equal(isClientFunnelEvent("request_metro_view"), true);
  assert.ok(CLIENT_FUNNEL_EVENTS.includes("coaches_view"));
  const admin = read("src/app/(private)/admin/funnel/page.tsx");
  const store = read("src/lib/funnel-store.ts");
  assert.match(admin, /Coaches page views/);
  assert.match(admin, /Create-account CTA clicks/);
  assert.match(store, /sessions\("coaches_view"\)/);
  assert.match(store, /sessions\("coaches_cta_click"\)/);
  assert.match(store, /sessions\("request_metro_view"\)/);
});

test("coach landing counts unique sessions and ignores TEST rows", () => {
  const counts = summarizeCoachLoopFunnel([
    { sessionKey: "a", audience: "coach", event: "coaches_view", step: "", isTest: false },
    { sessionKey: "a", audience: "coach", event: "coaches_view", step: "", isTest: false },
    { sessionKey: "a", audience: "coach", event: "coaches_cta_click", step: "", isTest: false },
    { sessionKey: "b", audience: "coach", event: "request_metro_view", step: "", isTest: false },
    { sessionKey: "c", audience: "coach", event: "coaches_view", step: "", isTest: true },
    { sessionKey: "c", audience: "coach", event: "coaches_cta_click", step: "", isTest: false },
  ]);
  assert.equal(counts.coachesView, 1);
  assert.equal(counts.coachesCtaClick, 1);
  assert.equal(counts.requestMetroView, 1);
});

test("coaches view and CTA click post a keepalive beacon instead of a cancellable server action", () => {
  const coaches = read("src/app/(public)/coaches/page.tsx");
  const beacon = read("src/components/funnel-beacon.tsx");
  const client = read("src/lib/funnel-beacon-client.ts");
  const ctas = read("src/components/coaches-signup-ctas.tsx");
  const route = read("src/app/api/funnel/route.ts");
  const recorder = read("src/lib/funnel-client.ts");
  assert.match(coaches, /event="coaches_view"/);
  assert.match(beacon, /postFunnelBeacon/);
  assert.doesNotMatch(beacon, /markFunnelStep/);
  assert.match(client, /\/api\/funnel/);
  assert.match(client, /keepalive:\s*true/);
  assert.match(ctas, /postFunnelBeacon\("coach", "coaches_cta_click"\)/);
  assert.doesNotMatch(ctas, /markFunnelStep/);
  assert.match(route, /recordClientFunnelStep/);
  assert.match(route, /await connection\(\)/);
  assert.doesNotMatch(route, /force-dynamic/);
  assert.match(recorder, /ensureFunnelSessionKey/);
  assert.match(recorder, /sessionKey/);
});

test("the request-metro page tells in-state coaches and parents they do not need the waitlist", () => {
  const page = read("src/app/(public)/request-metro/page.tsx");
  assert.match(page, /Request your area outside Indiana, Illinois, and Ohio/);
  assert.match(page, /In Indiana, Illinois, or Ohio\? You don&apos;t need this\. Create your coach account/);
  assert.match(page, /Create your coach account/);
  assert.match(page, /href=\{COACH_APPLY_PATH\}/);
  assert.match(page, /Parents: <Link href="\/sign-up">list your player<\/Link>/);
  assert.match(page, /RequestMetroSection/);
  const action = read("src/app/request-metro-actions.ts");
  assert.match(action, /metroIsAlreadyOpen/);
  assert.ok(page.indexOf("request-metro-in-state") < page.indexOf("<RequestMetroSection"));
});
