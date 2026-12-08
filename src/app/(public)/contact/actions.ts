"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supportEmail } from "@/lib/legal";
import {
  CONTACT_GLOBAL_DAILY,
  CONTACT_GLOBAL_HOURLY,
  CONTACT_PER_IP_DAILY,
  CONTACT_PER_IP_HOURLY,
  consumeRateLimits,
  hashKeyPart,
} from "@/lib/rate-limit";

const NAME_MAX = 80;
const EMAIL_MAX = 120;
const MESSAGE_MAX = 2000;
const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:]{2,}$/;
/** Honeypot field name. People never see it; bots often fill it. */
const HONEYPOT_FIELD = "website";

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function clientIp(): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || store.get("x-real-ip")?.trim() || "unknown";
}

export async function sendContact(formData: FormData) {
  // Honeypot: pretend it worked so bots do not learn they were caught.
  if (text(formData.get(HONEYPOT_FIELD))) redirect("/contact?sent=1");

  const name = text(formData.get("name"));
  const email = text(formData.get("email"));
  const message = text(formData.get("message"));
  if (
    name.length < 2 ||
    name.length > NAME_MAX ||
    email.length > EMAIL_MAX ||
    !EMAIL_RE.test(email) ||
    message.length < 8 ||
    message.length > MESSAGE_MAX
  ) {
    redirect("/contact?error=1");
  }

  const ip = hashKeyPart(await clientIp());
  const allowed = await consumeRateLimits([
    { key: `contact:ip:hour:${ip}`, ...CONTACT_PER_IP_HOURLY },
    { key: `contact:ip:day:${ip}`, ...CONTACT_PER_IP_DAILY },
    { key: "contact:global:hour", ...CONTACT_GLOBAL_HOURLY },
    { key: "contact:global:day", ...CONTACT_GLOBAL_DAILY },
  ]);
  if (!allowed) redirect("/contact?limited=1");

  const to = supportEmail();
  const key = process.env["RESEND_API_KEY"];
  const from = process.env["NOTIFY_FROM_EMAIL"];
  if (!to || !key || !from) redirect("/contact?error=1");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: email,
      subject: "Player Pool contact form",
      text: `${name} wrote:\n\n${message}`,
    }),
  });
  redirect(response.ok ? "/contact?sent=1" : "/contact?error=1");
}
