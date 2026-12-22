import { desc, sql } from "drizzle-orm";
import { emailDeliveryEvents, emailSuppressions } from "@/db/schema";
import { getDb } from "@/db";

export type EmailHealthEvent = {
  eventId: string;
  emailId: string | null;
  eventType: string;
  recipient: string;
  bounceType: string | null;
  createdAt: Date;
};

export type EmailHealthSuppression = {
  email: string;
  reason: string;
  createdAt: Date;
  clearedAt: Date | null;
};

export async function loadEmailHealth(): Promise<{
  bounceCount: number;
  complaintCount: number;
  failureCount: number;
  events: EmailHealthEvent[];
  suppressions: EmailHealthSuppression[];
}> {
  const db = getDb();
  if (!db) {
    return { bounceCount: 0, complaintCount: 0, failureCount: 0, events: [], suppressions: [] };
  }
  const [counts, events, suppressions] = await Promise.all([
    db
      .select({
        eventType: emailDeliveryEvents.eventType,
        total: sql<number>`count(*)::int`,
      })
      .from(emailDeliveryEvents)
      .groupBy(emailDeliveryEvents.eventType),
    db
      .select({
        eventId: emailDeliveryEvents.eventId,
        emailId: emailDeliveryEvents.emailId,
        eventType: emailDeliveryEvents.eventType,
        recipient: emailDeliveryEvents.recipient,
        bounceType: emailDeliveryEvents.bounceType,
        createdAt: emailDeliveryEvents.createdAt,
      })
      .from(emailDeliveryEvents)
      .orderBy(desc(emailDeliveryEvents.createdAt))
      .limit(50),
    db
      .select({
        email: emailSuppressions.email,
        reason: emailSuppressions.reason,
        createdAt: emailSuppressions.createdAt,
        clearedAt: emailSuppressions.clearedAt,
      })
      .from(emailSuppressions)
      .orderBy(desc(emailSuppressions.createdAt))
      .limit(100),
  ]);
  const countFor = (type: string) => counts.find((row) => row.eventType === type)?.total ?? 0;
  return {
    bounceCount: countFor("email.bounced"),
    complaintCount: countFor("email.complained"),
    failureCount: countFor("email.failed") + countFor("email.delivery_delayed"),
    events,
    suppressions,
  };
}
