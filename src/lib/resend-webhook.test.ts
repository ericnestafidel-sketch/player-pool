import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { handleResendWebhook } from "@/app/api/webhooks/resend/route";
import { emailIsSuppressed, setEmailSuppressionChecker } from "@/lib/email-suppression";
import { sendAlertsEmail } from "@/lib/alerts-mail";
import { sendNotificationsEmail } from "@/lib/marketplace-mail";
import {
  memoryResendEventStore,
  recordResendWebhookEvent,
  signResendWebhook,
  verifyResendWebhook,
} from "@/lib/resend-webhook";

const SECRET = "whsec_" + Buffer.from("resend-webhook-test-secret-value").toString("base64");
const NOW = new Date("2026-12-22T16:00:00.000Z");

function headersFor(body: string, timestamp = String(Math.floor(NOW.getTime() / 1000)), secret = SECRET) {
  const id = "msg_test_1";
  const headers = new Headers({
    "svix-id": id,
    "svix-timestamp": timestamp,
    "svix-signature": signResendWebhook({ secret, id, timestamp, body }),
  });
  return headers;
}

test("Svix verification accepts a valid signature and rejects invalid, missing, and stale ones", () => {
  const body = JSON.stringify({ type: "email.bounced", data: { to: ["coach@example.com"] } });
  const headers = headersFor(body);
  assert.equal(verifyResendWebhook({ body, headers, secret: SECRET, now: NOW }).ok, true);
  const bad = new Headers(headers);
  bad.set("svix-signature", "v1,bm90LXJlYWw=");
  assert.equal(verifyResendWebhook({ body, headers: bad, secret: SECRET, now: NOW }).ok, false);
  const missingSecret = verifyResendWebhook({ body, headers, secret: null, now: NOW });
  assert.equal(missingSecret.ok, false);
  if (!missingSecret.ok) assert.equal(missingSecret.reason, "missing_secret");
  const missingSignature = verifyResendWebhook({ body, headers: new Headers(), secret: SECRET, now: NOW });
  assert.equal(missingSignature.ok, false);
  if (!missingSignature.ok) assert.equal(missingSignature.reason, "missing_signature");
  const staleHeaders = headersFor(body, String(Math.floor(NOW.getTime() / 1000) - 6 * 60));
  const stale = verifyResendWebhook({ body, headers: staleHeaders, secret: SECRET, now: NOW });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.reason, "stale");
});

test("the webhook fails closed with 401 when the secret is unset or the signature is bad", async () => {
  const previous = process.env.RESEND_WEBHOOK_SECRET;
  delete process.env.RESEND_WEBHOOK_SECRET;
  const body = JSON.stringify({ type: "email.bounced", data: { to: ["coach@example.com"] } });
  const unsigned = await handleResendWebhook(
    new Request("https://player-pool.net/api/webhooks/resend", { method: "POST", body }),
    memoryResendEventStore(),
  );
  assert.equal(unsigned.status, 401);
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  const bad = await handleResendWebhook(
    new Request("https://player-pool.net/api/webhooks/resend", {
      method: "POST",
      body,
      headers: { "svix-id": "msg_x", "svix-timestamp": "1", "svix-signature": "v1,nope" },
    }),
    memoryResendEventStore(),
  );
  assert.equal(bad.status, 401);
  if (previous === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
  else process.env.RESEND_WEBHOOK_SECRET = previous;
});

test("bounce and complaint events log once and suppress the address", async () => {
  const store = memoryResendEventStore();
  const bounce = {
    type: "email.bounced",
    data: { email_id: "re_1", to: ["Coach@Example.com"], bounce: { type: "Permanent" } },
  };
  const first = await recordResendWebhookEvent({ eventId: "msg_bounce", payload: bounce, store });
  const second = await recordResendWebhookEvent({ eventId: "msg_bounce", payload: bounce, store });
  assert.equal(first.logged, 1);
  assert.equal(first.suppressed, 1);
  assert.equal(second.duplicate, true);
  assert.equal(store.events.length, 1);
  assert.equal(store.suppressed.get("coach@example.com"), "bounced");

  const complaint = await recordResendWebhookEvent({
    eventId: "msg_complaint",
    payload: { type: "email.complained", data: { email_id: "re_2", to: ["parent@example.com"] } },
    store,
  });
  assert.equal(complaint.suppressed, 1);
  assert.equal(store.suppressed.get("parent@example.com"), "complained");

  const transient = await recordResendWebhookEvent({
    eventId: "msg_soft",
    payload: {
      type: "email.bounced",
      data: { email_id: "re_3", to: ["soft@example.com"], bounce: { type: "Transient" } },
    },
    store,
  });
  assert.equal(transient.logged, 1);
  assert.equal(transient.suppressed, 0);
});

test("a signed bounce webhook records through the route handler", async () => {
  const previous = process.env.RESEND_WEBHOOK_SECRET;
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  const store = memoryResendEventStore();
  const body = JSON.stringify({
    type: "email.complained",
    data: { email_id: "re_9", to: ["coach@example.com"] },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const id = "msg_route_1";
  const response = await handleResendWebhook(
    new Request("https://player-pool.net/api/webhooks/resend", {
      method: "POST",
      body,
      headers: {
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": signResendWebhook({ secret: SECRET, id, timestamp, body }),
      },
    }),
    store,
  );
  assert.equal(response.status, 200);
  assert.equal(store.events.length, 1);
  if (previous === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
  else process.env.RESEND_WEBHOOK_SECRET = previous;
});

test("suppressed addresses are skipped by automated send helpers", async () => {
  setEmailSuppressionChecker(async (email) => email === "blocked@example.com");
  const previousKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "re_test";
  try {
    assert.equal(await emailIsSuppressed("blocked@example.com"), true);
    assert.equal(await sendAlertsEmail("blocked@example.com", { subject: "Hi", text: "Hi" }), "suppressed");
    assert.equal(
      await sendNotificationsEmail("blocked@example.com", { subject: "Hi", text: "Hi" }),
      "suppressed",
    );
  } finally {
    setEmailSuppressionChecker(null);
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
});

test("send helpers and admin email-health are wired, and no third cron was added", () => {
  const alerts = readFileSync(path.join(process.cwd(), "src/lib/alerts-mail.ts"), "utf8");
  const marketplace = readFileSync(path.join(process.cwd(), "src/lib/marketplace-mail.ts"), "utf8");
  const coachMail = readFileSync(path.join(process.cwd(), "src/lib/new-player-alert.ts"), "utf8");
  assert.match(alerts, /emailIsSuppressed/);
  assert.match(marketplace, /emailIsSuppressed/);
  assert.match(coachMail, /emailIsSuppressed/);
  const admin = readFileSync(path.join(process.cwd(), "src/app/(private)/admin/email-health/page.tsx"), "utf8");
  assert.match(admin, /Clear suppression/);
  const nav = readFileSync(path.join(process.cwd(), "src/components/admin-nav.tsx"), "utf8");
  assert.match(nav, /\/admin\/email-health/);
  const proxy = readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");
  assert.match(proxy, /\/api\/webhooks\/resend/);
  const vercel = readFileSync(path.join(process.cwd(), "vercel.json"), "utf8");
  assert.equal((vercel.match(/"path"/g) ?? []).length, 2);
});
