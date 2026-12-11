import { verifyWebhook, type WebhookEvent } from "@clerk/backend/webhooks";
import {
  removeRecordsForDeletedClerkUser,
  type ClerkRemovalResult,
} from "@/lib/account-removal";

export type ClerkUserRemover = (userId: string) => Promise<ClerkRemovalResult>;

/** Clerk user ids look like `user_` plus letters and digits. */
export function isClerkUserId(value: string): boolean {
  return /^user_[A-Za-z0-9]{1,120}$/.test(value);
}

/**
 * POST /api/webhooks/clerk
 * Verifies the Svix signature with CLERK_WEBHOOK_SECRET (Clerk's verifyWebhook helper).
 * If the secret is unset, fail closed with 503. Never accept an unsigned body.
 * `user.deleted` removes the matching Postgres account. A repeat delivery is 200.
 */
export async function handleClerkWebhook(
  request: Request,
  remove: ClerkUserRemover = removeRecordsForDeletedClerkUser,
): Promise<Response> {
  const secret = process.env.CLERK_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) return new Response("Webhook is not configured.", { status: 503 });

  let event: WebhookEvent;
  try {
    event = await verifyWebhook(request, { signingSecret: secret });
  } catch {
    return new Response("Invalid signature.", { status: 400 });
  }

  if (event.type !== "user.deleted") return new Response("ok");
  const userId = event.data.id?.trim() ?? "";
  if (!isClerkUserId(userId)) return new Response("ok");

  try {
    const result = await remove(userId);
    if (result === "no-db") return new Response("Database is not configured.", { status: 503 });
  } catch (error) {
    console.error("Clerk user.deleted cleanup failed", error instanceof Error ? error.name : "");
    return new Response("Could not delete the account.", { status: 500 });
  }
  return new Response("ok");
}

export async function POST(request: Request) {
  return handleClerkWebhook(request);
}
