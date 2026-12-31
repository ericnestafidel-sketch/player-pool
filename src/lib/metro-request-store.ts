import { desc } from "drizzle-orm";
import { metroRequests } from "@/db/schema";
import { getDb } from "@/db";
import {
  aggregateMetroCounts,
  metroIsAlreadyOpen,
  metroRequestAdminCsv,
  metroRequestUtmColumns,
  metroStateFromKey,
  publicMetroCounts,
  type AdminMetroCount,
  type MetroRequestRecord,
  type NormalizedMetroRequest,
  type PublicMetroCount,
} from "@/lib/metro-request";
import type { UtmTouch } from "@/lib/utm";

function asRecord(row: typeof metroRequests.$inferSelect): MetroRequestRecord {
  return {
    email: row.email,
    metro: row.metro,
    metroKey: row.metroKey,
    role: row.role,
    createdAt: row.createdAt,
    utmSource: row.utmSource,
    utmMedium: row.utmMedium,
    utmCampaign: row.utmCampaign,
    utmContent: row.utmContent,
    utmTerm: row.utmTerm,
    landingPage: row.landingPage,
    firstTouchAt: row.firstTouchAt,
    misrouted: Boolean(row.misrouted) || metroIsAlreadyOpen(metroStateFromKey(row.metroKey)),
  };
}

/** Insert one waitlist row. A repeat email + metro is a no-op and still counts as success. */
export async function saveMetroRequest(
  input: NormalizedMetroRequest,
  touch: UtmTouch | null,
): Promise<"saved" | "duplicate" | "unavailable" | "already_open"> {
  if (metroIsAlreadyOpen(metroStateFromKey(input.metroKey))) return "already_open";
  const db = getDb();
  if (!db) return "unavailable";
  try {
    const inserted = await db
      .insert(metroRequests)
      .values({
        email: input.email,
        metro: input.metro,
        metroKey: input.metroKey,
        role: input.role,
        misrouted: false,
        ...metroRequestUtmColumns(touch),
      })
      .onConflictDoNothing({
        target: [metroRequests.email, metroRequests.metroKey],
      })
      .returning({ id: metroRequests.id });
    return inserted.length > 0 ? "saved" : "duplicate";
  } catch (error) {
    console.error("Could not save a metro request", error instanceof Error ? error.name : "");
    return "unavailable";
  }
}

export async function loadPublicMetroCounts(): Promise<PublicMetroCount[]> {
  const db = getDb();
  if (!db) return [];
  try {
    const rows = await db
      .select({
        metro: metroRequests.metro,
        metroKey: metroRequests.metroKey,
        role: metroRequests.role,
        misrouted: metroRequests.misrouted,
      })
      .from(metroRequests);
    return publicMetroCounts(rows);
  } catch (error) {
    console.error("Could not load public metro counts", error instanceof Error ? error.name : "");
    return [];
  }
}

export async function loadAdminMetroRequests(): Promise<{
  rows: MetroRequestRecord[];
  counts: AdminMetroCount[];
  csv: string;
} | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const stored = await db.select().from(metroRequests).orderBy(desc(metroRequests.createdAt));
    const rows = stored.map(asRecord);
    return {
      rows,
      counts: aggregateMetroCounts(rows),
      csv: metroRequestAdminCsv(rows),
    };
  } catch (error) {
    console.error("Could not load admin metro requests", error instanceof Error ? error.name : "");
    return null;
  }
}
