import {
  dbResendEventStore,
  recordResendWebhookEvent,
  verifyResendWebhook,
  type ResendEventStore,
} from "@/lib/resend-webhook";

/**
 * POST /api/webhooks/resend
 * Verifies the Svix signature with RESEND_WEBHOOK_SECRET.
 * Missing secret, missing signature, invalid signature, or a stale timestamp is 401.
 */
export async function handleResendWebhook(
  request: Request,
  store: ResendEventStore = dbResendEventStore,
): Promise<Response> {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) return new Response("Unauthorized", { status: 401 });
  const body = await request.text();
  const verified = verifyResendWebhook({ body, headers: request.headers, secret });
  if (!verified.ok) return new Response("Unauthorized", { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response("Invalid payload.", { status: 400 });
  }
  const eventId = request.headers.get("svix-id")?.trim() ?? "";
  if (!eventId) return new Response("Unauthorized", { status: 401 });
  try {
    await recordResendWebhookEvent({ eventId, payload, store });
  } catch (error) {
    console.error("Resend webhook logging failed", error instanceof Error ? error.name : "");
    return new Response("Could not record the event.", { status: 500 });
  }
  return new Response("ok");
}

export async function POST(request: Request) {
  return handleResendWebhook(request);
}
