import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { coaches, players } from "@/db/schema";
import { getDb } from "@/db";
import {
  UTM_COOKIE,
  chooseSignupAttribution,
  parseUtmTouch,
  utmColumns,
  utmTouchFromDraftAttribution,
  type UtmTouch,
} from "@/lib/utm";

export async function readUtmCookie(now = new Date()): Promise<UtmTouch | null> {
  try {
    const store = await cookies();
    return parseUtmTouch(store.get(UTM_COOKIE)?.value, now);
  } catch {
    return null;
  }
}

export function fallbackUtmTouch(input: {
  draftAttribution?: Record<string, string> | null;
  formValue?: string | null;
  now?: Date;
}): UtmTouch | null {
  const now = input.now ?? new Date();
  return (
    parseUtmTouch(input.formValue, now) ?? utmTouchFromDraftAttribution(input.draftAttribution ?? null, now)
  );
}

/** Copy first-touch UTMs onto a new player listing. Does not overwrite a stored touch. */
export async function persistPlayerUtm(input: {
  playerId: string;
  fallback?: UtmTouch | null;
}): Promise<void> {
  try {
    const touch = chooseSignupAttribution(await readUtmCookie(), input.fallback ?? null);
    if (!touch) return;
    const db = getDb();
    if (!db) return;
    const columns = utmColumns(touch);
    await db
      .update(players)
      .set(columns)
      .where(and(eq(players.id, input.playerId), isNull(players.firstTouchAt)));
  } catch (error) {
    console.error("Could not store player UTM attribution", error instanceof Error ? error.name : "");
  }
}

/** Copy first-touch UTMs onto a new coach record. Does not overwrite a stored touch. */
export async function persistCoachUtm(coachId: string, fallback?: UtmTouch | null): Promise<void> {
  try {
    const touch = chooseSignupAttribution(await readUtmCookie(), fallback ?? null);
    if (!touch) return;
    const db = getDb();
    if (!db) return;
    const columns = utmColumns(touch);
    await db
      .update(coaches)
      .set(columns)
      .where(and(eq(coaches.userId, coachId), isNull(coaches.firstTouchAt)));
  } catch (error) {
    console.error("Could not store coach UTM attribution", error instanceof Error ? error.name : "");
  }
}
