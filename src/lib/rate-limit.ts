import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { rateLimits } from "@/db/schema";
import { getDb } from "@/db";

export type RateRule = {
  /** Opaque key, for example "contact:ip:<hash>" or "notify:day:<userId>". */
  key: string;
  limit: number;
  windowMs: number;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Public contact form limits. */
export const CONTACT_PER_IP_HOURLY: Omit<RateRule, "key"> = { limit: 3, windowMs: HOUR_MS };
export const CONTACT_PER_IP_DAILY: Omit<RateRule, "key"> = { limit: 10, windowMs: DAY_MS };
export const CONTACT_GLOBAL_HOURLY: Omit<RateRule, "key"> = { limit: 30, windowMs: HOUR_MS };
export const CONTACT_GLOBAL_DAILY: Omit<RateRule, "key"> = { limit: 100, windowMs: DAY_MS };

/** Public Request Your Metro waitlist limits. */
export const METRO_PER_IP_HOURLY: Omit<RateRule, "key"> = { limit: 6, windowMs: HOUR_MS };
export const METRO_PER_IP_DAILY: Omit<RateRule, "key"> = { limit: 20, windowMs: DAY_MS };
export const METRO_GLOBAL_HOURLY: Omit<RateRule, "key"> = { limit: 60, windowMs: HOUR_MS };
export const METRO_GLOBAL_DAILY: Omit<RateRule, "key"> = { limit: 200, windowMs: DAY_MS };

/** Notification email limits (M3). */
export const NOTIFY_THREAD_WINDOW_MS = HOUR_MS;
export const NOTIFY_PER_RECIPIENT_DAILY = 10;
export const NOTIFY_BOARD_WINDOW_MS = 6 * HOUR_MS;

const KEEP_MS = 2 * DAY_MS;

/** Hash so raw IP addresses are not stored. */
export function hashKeyPart(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/**
 * Count one hit against each rule, in order, stopping at the first rule that is over its limit
 * (so a blocked per-thread check does not use up the recipient's daily allowance). Returns false when any rule is already at
 * its limit (the hit is still counted, so repeated attempts stay blocked).
 * Fails closed when the database is missing or errors.
 */
export async function consumeRateLimits(rules: RateRule[], now = new Date()): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  let allowed = true;
  try {
    for (const rule of rules) {
      const cutoff = new Date(now.getTime() - rule.windowMs);
      const [row] = await db
        .insert(rateLimits)
        .values({ key: rule.key, count: 1, windowStart: now })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`case when ${rateLimits.windowStart} < ${cutoff} then 1 else ${rateLimits.count} + 1 end`,
            windowStart: sql`case when ${rateLimits.windowStart} < ${cutoff} then ${now} else ${rateLimits.windowStart} end`,
          },
        })
        .returning({ count: rateLimits.count });
      if (!row || row.count > rule.limit) {
        allowed = false;
        break;
      }
    }
    // Housekeeping: drop windows older than two days.
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - KEEP_MS)));
  } catch (error) {
    console.error("Rate limit check failed", error instanceof Error ? error.name : "");
    return false;
  }
  return allowed;
}
