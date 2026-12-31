import { connection } from "next/server";
import { recordClientFunnelStep } from "@/lib/funnel-client";
import type { FunnelAudience } from "@/lib/funnel";

function asAudience(value: unknown): FunnelAudience | null {
  return value === "parent" || value === "coach" ? value : null;
}

async function readPayload(request: Request): Promise<{ audience: FunnelAudience; event: string; step: string } | null> {
  const contentType = request.headers.get("content-type") ?? "";
  let raw: unknown;
  try {
    if (contentType.includes("application/json") || contentType.includes("text/plain") || !contentType) {
      const text = await request.text();
      raw = text ? JSON.parse(text) : null;
    } else {
      const form = await request.formData();
      raw = {
        audience: form.get("audience"),
        event: form.get("event"),
        step: form.get("step"),
      };
    }
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const body = raw as { audience?: unknown; event?: unknown; step?: unknown };
  const audience = asAudience(body.audience);
  const event = typeof body.event === "string" ? body.event : "";
  const step = typeof body.step === "string" ? body.step : "";
  if (!audience || !event) return null;
  return { audience, event, step };
}

/** Anonymous landing beacons. Uses keepalive fetch so a Link navigation cannot cancel the write. */
export async function POST(request: Request) {
  await connection();
  const payload = await readPayload(request);
  if (!payload) {
    return Response.json({ ok: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  await recordClientFunnelStep(payload.audience, payload.event, payload.step);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
