import { sendAlertsEmail } from "@/lib/alerts-mail";
import { METRO_CONFIRMATION, METRO_CONFIRMATION_NEXT } from "@/lib/metro-request";
import { emailOrigin } from "@/lib/email-layout";

export const METRO_CONFIRMATION_SUBJECT = "You're on the Player Pool metro waitlist";

export function metroConfirmationCopy(metro: string): { subject: string; text: string } {
  const origin = emailOrigin();
  const text = [
    METRO_CONFIRMATION,
    "",
    METRO_CONFIRMATION_NEXT,
    "",
    `Metro requested: ${metro}`,
    "",
    `Coach account: ${origin}/coach/apply`,
    `Parent listing: ${origin}/sign-up`,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: METRO_CONFIRMATION_SUBJECT, text };
}

export async function sendMetroConfirmation(email: string, metro: string) {
  return sendAlertsEmail(email, metroConfirmationCopy(metro));
}
