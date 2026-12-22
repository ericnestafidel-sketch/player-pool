import { eq, isNull } from "drizzle-orm";
import { emailSuppressions } from "@/db/schema";
import { getDb } from "@/db";

export type SuppressionReason = "bounced" | "complained";

export function normalizeEmailAddress(value: string): string {
  return value.trim().toLowerCase();
}

export function suppressionIsActive(row: { clearedAt: Date | null } | null | undefined): boolean {
  return Boolean(row && row.clearedAt === null);
}

type SuppressionChecker = (email: string) => Promise<boolean>;

async function dbEmailIsSuppressed(email: string): Promise<boolean> {
  const db = getDb();
  const normalized = normalizeEmailAddress(email);
  if (!db || !normalized) return false;
  try {
    const [row] = await db
      .select({ clearedAt: emailSuppressions.clearedAt })
      .from(emailSuppressions)
      .where(eq(emailSuppressions.email, normalized))
      .limit(1);
    return suppressionIsActive(row);
  } catch (error) {
    console.error("Could not check email suppression", error instanceof Error ? error.name : "");
    return false;
  }
}

let checker: SuppressionChecker = dbEmailIsSuppressed;

/** Tests replace the lookup. Production uses the suppressions table. */
export function setEmailSuppressionChecker(next: SuppressionChecker | null): void {
  checker = next ?? dbEmailIsSuppressed;
}

/** True when this address hard-bounced or complained and an admin has not cleared it. */
export async function emailIsSuppressed(email: string): Promise<boolean> {
  const normalized = normalizeEmailAddress(email);
  if (!normalized) return false;
  return checker(normalized);
}

export async function suppressEmailAddress(input: {
  email: string;
  reason: SuppressionReason;
  eventId?: string | null;
}): Promise<void> {
  const db = getDb();
  const email = normalizeEmailAddress(input.email);
  if (!db || !email) return;
  await db
    .insert(emailSuppressions)
    .values({
      email,
      reason: input.reason,
      eventId: input.eventId ?? null,
      clearedAt: null,
      clearedBy: null,
    })
    .onConflictDoUpdate({
      target: emailSuppressions.email,
      set: {
        reason: input.reason,
        eventId: input.eventId ?? null,
        clearedAt: null,
        clearedBy: null,
        createdAt: new Date(),
      },
    });
}

export async function clearEmailSuppression(email: string, adminId: string): Promise<boolean> {
  const db = getDb();
  const normalized = normalizeEmailAddress(email);
  if (!db || !normalized) return false;
  const [row] = await db
    .update(emailSuppressions)
    .set({ clearedAt: new Date(), clearedBy: adminId })
    .where(eq(emailSuppressions.email, normalized))
    .returning({ email: emailSuppressions.email });
  return Boolean(row);
}

export async function listActiveSuppressions(): Promise<
  { email: string; reason: string; createdAt: Date }[]
> {
  const db = getDb();
  if (!db) return [];
  return db
    .select({
      email: emailSuppressions.email,
      reason: emailSuppressions.reason,
      createdAt: emailSuppressions.createdAt,
    })
    .from(emailSuppressions)
    .where(isNull(emailSuppressions.clearedAt));
}
