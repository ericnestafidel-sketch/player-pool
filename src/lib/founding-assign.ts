import { sql } from "drizzle-orm";
import { coaches } from "@/db/schema";
import type { Database } from "@/db";
import { coachAccountIsLiveSql, liveFoundingCoachWhere } from "@/lib/founding-query";
import { nextFoundingNumber } from "@/lib/founding";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Blanked coaches keep a unique founding number after Clerk deletion when a
 * safety report holds the row. Clear those numbers so the next live coach can
 * take the next live number. Real coaches are not updated.
 */
export async function releaseBlankedFoundingNumbers(tx: Tx): Promise<void> {
  await tx.execute(sql`
    update coaches as c
    set founding_number = null
    from users as u
    where u.id = c.user_id
      and c.founding_number is not null
      and (
        c.full_name = 'Deleted account'
        or u.email = ('deleted-' || c.user_id || '@deleted.invalid')
      )
  `);
}

export async function liveFoundingStats(tx: Tx): Promise<{ count: number; max: number }> {
  const [countRow] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(coaches)
    .where(liveFoundingCoachWhere());
  const [maxRow] = await tx
    .select({ max: sql<number>`coalesce(max(${coaches.foundingNumber}), 0)::int` })
    .from(coaches)
    .where(coachAccountIsLiveSql());
  return {
    count: countRow?.total ?? 0,
    max: maxRow?.max ?? 0,
  };
}

export async function assignNextFoundingNumber(tx: Tx): Promise<number | null> {
  await releaseBlankedFoundingNumbers(tx);
  const stats = await liveFoundingStats(tx);
  return nextFoundingNumber({
    liveFoundingCount: stats.count,
    liveMaxFoundingNumber: stats.max,
  });
}
