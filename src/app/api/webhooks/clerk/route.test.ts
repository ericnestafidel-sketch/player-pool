import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, test } from "node:test";
import { Webhook } from "standardwebhooks";
import { handleClerkWebhook, isClerkUserId } from "@/app/api/webhooks/clerk/route";
import type { ClerkRemovalResult } from "@/lib/account-removal";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const originalSecret = process.env.CLERK_WEBHOOK_SECRET;
const originalPublishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const originalClerk = process.env.CLERK_SECRET_KEY;

afterEach(() => {
  restore("CLERK_WEBHOOK_SECRET", originalSecret);
  restore("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", originalPublishable);
  restore("CLERK_SECRET_KEY", originalClerk);
});

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function signingSecret(): string {
  return "whsec_" + randomBytes(24).toString("base64");
}

function signedRequest(secret: string, body: string, signatureOverride?: string): Request {
  const webhook = new Webhook(secret);
  const id = "msg_" + randomBytes(8).toString("hex");
  const timestamp = new Date();
  const signature = signatureOverride ?? webhook.sign(id, timestamp, body);
  return new Request("https://player-pool.net/api/webhooks/clerk", {
    method: "POST",
    body,
    headers: {
      "svix-id": id,
      "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "svix-signature": signature,
    },
  });
}

test("isClerkUserId accepts Clerk ids only", () => {
  assert.equal(isClerkUserId("user_2abcDEF123"), true);
  assert.equal(isClerkUserId("user_"), false);
  assert.equal(isClerkUserId("parent_2abc"), false);
  assert.equal(isClerkUserId(""), false);
});

test("the webhook fails closed when CLERK_WEBHOOK_SECRET is unset", async () => {
  delete process.env.CLERK_WEBHOOK_SECRET;
  const calls: string[] = [];
  const response = await handleClerkWebhook(
    signedRequest(signingSecret(), JSON.stringify({ type: "user.deleted", data: { id: "user_abc" } })),
    async (userId) => {
      calls.push(userId);
      return "removed";
    },
  );
  assert.equal(response.status, 503);
  assert.equal(calls.length, 0);
});

test("a bad signature is rejected and does not delete", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const calls: string[] = [];
  const response = await handleClerkWebhook(
    signedRequest(secret, JSON.stringify({ type: "user.deleted", data: { id: "user_abc" } }), "v1,bm90LXJlYWw="),
    async (userId) => {
      calls.push(userId);
      return "removed";
    },
  );
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("a signed user.deleted event deletes that user and a repeat is still ok", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const calls: string[] = [];
  const body = JSON.stringify({
    type: "user.deleted",
    data: { id: "user_2abcDEF123", deleted: true, object: "user" },
  });
  const remove = async (userId: string): Promise<ClerkRemovalResult> => {
    calls.push(userId);
    return calls.length === 1 ? "removed" : "absent";
  };
  const first = await handleClerkWebhook(signedRequest(secret, body), remove);
  const second = await handleClerkWebhook(signedRequest(secret, body), remove);
  assert.equal(first.status, 200);
  assert.equal(await first.text(), "ok");
  assert.equal(second.status, 200);
  assert.deepEqual(calls, ["user_2abcDEF123", "user_2abcDEF123"]);
});

test("other signed events are acknowledged and do not delete", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const calls: string[] = [];
  const response = await handleClerkWebhook(
    signedRequest(secret, JSON.stringify({ type: "user.created", data: { id: "user_2abcDEF123" } })),
    async (userId) => {
      calls.push(userId);
      return "removed";
    },
  );
  assert.equal(response.status, 200);
  assert.equal(calls.length, 0);
});

test("a database that is not configured makes Clerk retry", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const response = await handleClerkWebhook(
    signedRequest(
      secret,
      JSON.stringify({ type: "user.deleted", data: { id: "user_2abcDEF123", deleted: true } }),
    ),
    async () => "no-db",
  );
  assert.equal(response.status, 503);
});

test("cleanup failures are a 500 so Clerk retries", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const response = await handleClerkWebhook(
    signedRequest(
      secret,
      JSON.stringify({ type: "user.deleted", data: { id: "user_2abcDEF123", deleted: true } }),
    ),
    async () => {
      throw new Error("db down");
    },
  );
  assert.equal(response.status, 500);
});

test("a signed event with a non-user id does not delete", async () => {
  const secret = signingSecret();
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const calls: string[] = [];
  const response = await handleClerkWebhook(
    signedRequest(secret, JSON.stringify({ type: "user.deleted", data: { id: "not-a-clerk-id" } })),
    async (userId) => {
      calls.push(userId);
      return "removed";
    },
  );
  assert.equal(response.status, 200);
  assert.equal(calls.length, 0);
});

test("the clerk webhook route is not sent through Clerk sign-in", async () => {
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_dummy";
  process.env.CLERK_SECRET_KEY = "sk_test_dummy";
  const response = await proxy(
    new NextRequest("https://player-pool.net/api/webhooks/clerk", { method: "POST" }),
    {} as never,
  );
  assert.equal(response?.status, 200);
  assert.equal(response?.headers.get("location"), null);
});
