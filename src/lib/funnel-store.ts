import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { funnelEvents, funnelLinks } from "@/db/schema";
import { getDb } from "@/db";
import { PICKUP_FUNNEL_STEP } from "@/lib/cooperstown-pickup";
import {
  FUNNEL_COOKIE,
  funnelEventKeepsStep,
  isFunnelSessionKey,
  summarizeFunnel,
  type FunnelAudience,
  type FunnelEventName,
  type FunnelEventRow,
  type FunnelSummary,
} from "@/lib/funnel";

export async function readFunnelSession(): Promise<string | null> {
  try {
    const store = await cookies();
    const value = store.get(FUNNEL_COOKIE)?.value;
    return isFunnelSessionKey(value) ? value : null;
  } catch {
    return null;
  }
}

async function sessionForUser(userId: string, audience: FunnelAudience): Promise<string | null> {
  const cookie = await readFunnelSession();
  const db = getDb();
  if (!db) return cookie;
  const [link] = await db
    .select({ sessionKey: funnelLinks.sessionKey })
    .from(funnelLinks)
    .where(and(eq(funnelLinks.userId, userId), eq(funnelLinks.audience, audience)))
    .limit(1);
  return link?.sessionKey ?? cookie;
}

/** Insert one anonymous step. A repeat of the same session and event is ignored. TEST marks the whole session. */
export async function recordFunnelEvent(input: {
  audience: FunnelAudience;
  event: FunnelEventName;
  step?: string;
  userId?: string | null;
  isTest?: boolean;
  sessionKey?: string | null;
}): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const sessionKey = isFunnelSessionKey(input.sessionKey)
      ? input.sessionKey
      : input.userId
        ? await sessionForUser(input.userId, input.audience)
        : await readFunnelSession();
    if (!sessionKey) return;
    const step = (input.step ?? "").slice(0, 40);
    if (!funnelEventKeepsStep(input.event)) {
      const [existing] = await db
        .select({ id: funnelEvents.id, step: funnelEvents.step })
        .from(funnelEvents)
        .where(
          and(
            eq(funnelEvents.sessionKey, sessionKey),
            eq(funnelEvents.audience, input.audience),
            eq(funnelEvents.event, input.event),
          ),
        )
        .limit(1);
      if (existing) {
        if (input.event === "start" && step === PICKUP_FUNNEL_STEP && existing.step !== PICKUP_FUNNEL_STEP) {
          await db.update(funnelEvents).set({ step: PICKUP_FUNNEL_STEP }).where(eq(funnelEvents.id, existing.id));
        }
      } else {
        await db
          .insert(funnelEvents)
          .values({
            sessionKey,
            audience: input.audience,
            event: input.event,
            step,
            isTest: Boolean(input.isTest),
          })
          .onConflictDoNothing({
            target: [funnelEvents.sessionKey, funnelEvents.audience, funnelEvents.event, funnelEvents.step],
          });
      }
    } else {
      await db
        .insert(funnelEvents)
        .values({
          sessionKey,
          audience: input.audience,
          event: input.event,
          step,
          isTest: Boolean(input.isTest),
        })
        .onConflictDoNothing({
          target: [funnelEvents.sessionKey, funnelEvents.audience, funnelEvents.event, funnelEvents.step],
        });
    }
    if (input.userId) {
      await db
        .insert(funnelLinks)
        .values({ sessionKey, userId: input.userId, audience: input.audience })
        .onConflictDoNothing();
    }
    if (input.isTest) {
      await db.update(funnelEvents).set({ isTest: true }).where(eq(funnelEvents.sessionKey, sessionKey));
    }
  } catch (error) {
    console.error("Could not record a funnel step", error instanceof Error ? error.name : "");
  }
}

export async function loadFunnelSummary(): Promise<FunnelSummary | null> {
  const db = getDb();
  if (!db) return null;
  const rows = await db
    .select({
      sessionKey: funnelEvents.sessionKey,
      audience: funnelEvents.audience,
      event: funnelEvents.event,
      step: funnelEvents.step,
      isTest: funnelEvents.isTest,
      createdAt: funnelEvents.createdAt,
    })
    .from(funnelEvents);
  const ordered = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const events: FunnelEventRow[] = ordered.flatMap((row) => {
    if (row.audience !== "parent" && row.audience !== "coach") return [];
    if (
      row.event !== "start" &&
      row.event !== "draft_start" &&
      row.event !== "screen1_complete" &&
      row.event !== "preview_view" &&
      row.event !== "account_start" &&
      row.event !== "account_created" &&
      row.event !== "listing_visible" &&
      row.event !== "listing_published" &&
      row.event !== "coach_approved" &&
      row.event !== "first_search" &&
      row.event !== "dropoff" &&
      row.event !== "resume_link_clicked"
    ) {
      return [];
    }
    return [
      {
        sessionKey: row.sessionKey,
        audience: row.audience,
        event: row.event,
        step: row.step,
        isTest: row.isTest,
      },
    ];
  });
  return summarizeFunnel(events);
}

export type CoachLoopFunnelCounts = {
  coachesView: number;
  coachesCtaClick: number;
  requestMetroView: number;
  requestMetroSubmit: number;
  requestMetroInState: number;
  coachApplyView: number;
  coachAccountCreated: number;
  coachApplicationSubmitted: number;
};

function emptyCoachLoopCounts(): CoachLoopFunnelCounts {
  return {
    coachesView: 0,
    coachesCtaClick: 0,
    requestMetroView: 0,
    requestMetroSubmit: 0,
    requestMetroInState: 0,
    coachApplyView: 0,
    coachAccountCreated: 0,
    coachApplicationSubmitted: 0,
  };
}

export type CoachLoopFunnelRow = {
  sessionKey: string;
  audience: string;
  event: string;
  step: string;
  isTest: boolean;
};

/** Count unique anonymous sessions for the coach landing loop. TEST sessions are excluded. */
export function summarizeCoachLoopFunnel(rows: readonly CoachLoopFunnelRow[]): CoachLoopFunnelCounts {
  const testSessions = new Set(rows.filter((row) => row.isTest).map((row) => `${row.audience}:${row.sessionKey}`));
  const kept = rows.filter((row) => !testSessions.has(`${row.audience}:${row.sessionKey}`));
  const sessions = (event: string, pred?: (step: string) => boolean, audience?: string) =>
    new Set(
      kept
        .filter(
          (row) =>
            row.event === event &&
            (!pred || pred(row.step)) &&
            (!audience || row.audience === audience),
        )
        .map((row) => `${row.audience}:${row.sessionKey}`),
    ).size;
  return {
    coachesView: sessions("coaches_view"),
    coachesCtaClick: sessions("coaches_cta_click"),
    requestMetroView: sessions("request_metro_view"),
    requestMetroSubmit: sessions("request_metro_submit"),
    requestMetroInState: sessions("request_metro_submit", (step) => step.includes(":in:")),
    coachApplyView: sessions("coach_apply_view", undefined, "coach") || sessions("start", undefined, "coach"),
    coachAccountCreated: sessions("account_created", undefined, "coach"),
    coachApplicationSubmitted:
      sessions("coach_application_submitted", undefined, "coach") ||
      sessions("account_created", undefined, "coach"),
  };
}

/** Anonymous coach-landing counts. In-state metro submits should stay at 0 after the guardrail. */
export async function loadCoachLoopFunnel(): Promise<CoachLoopFunnelCounts | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const rows = await db
      .select({
        sessionKey: funnelEvents.sessionKey,
        audience: funnelEvents.audience,
        event: funnelEvents.event,
        step: funnelEvents.step,
        isTest: funnelEvents.isTest,
      })
      .from(funnelEvents);
    return summarizeCoachLoopFunnel(rows);
  } catch (error) {
    console.error("Could not load coach landing funnel counts", error instanceof Error ? error.name : "");
    return emptyCoachLoopCounts();
  }
}

/** Anonymous count of signed resume-link opens. No email or child details. */
export async function countResumeLinkClicks(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  try {
    const rows = await db
      .select({ sessionKey: funnelEvents.sessionKey, isTest: funnelEvents.isTest })
      .from(funnelEvents)
      .where(and(eq(funnelEvents.audience, "parent"), eq(funnelEvents.event, "resume_link_clicked")));
    const testSessions = new Set(rows.filter((row) => row.isTest).map((row) => row.sessionKey));
    return new Set(rows.filter((row) => !testSessions.has(row.sessionKey)).map((row) => row.sessionKey)).size;
  } catch (error) {
    console.error("Could not count resume-link clicks", error instanceof Error ? error.name : "");
    return 0;
  }
}

/** Anonymous count of /board sticky List your player clicks. No child or contact data. */
export async function countBoardStickyCtaClicks(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  try {
    const rows = await db
      .select({ sessionKey: funnelEvents.sessionKey, isTest: funnelEvents.isTest })
      .from(funnelEvents)
      .where(and(eq(funnelEvents.audience, "parent"), eq(funnelEvents.event, "board_sticky_cta_click")));
    const testSessions = new Set(rows.filter((row) => row.isTest).map((row) => row.sessionKey));
    return new Set(rows.filter((row) => !testSessions.has(row.sessionKey)).map((row) => row.sessionKey)).size;
  } catch (error) {
    console.error("Could not count board sticky CTA clicks", error instanceof Error ? error.name : "");
    return 0;
  }
}

/** Anonymous count of preview finish-later email requests. No email or child details. */
export async function countFinishLaterRequests(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  try {
    const rows = await db
      .select({ sessionKey: funnelEvents.sessionKey, isTest: funnelEvents.isTest })
      .from(funnelEvents)
      .where(and(eq(funnelEvents.audience, "parent"), eq(funnelEvents.event, "finish_later_requested")));
    const testSessions = new Set(rows.filter((row) => row.isTest).map((row) => row.sessionKey));
    return new Set(rows.filter((row) => !testSessions.has(row.sessionKey)).map((row) => row.sessionKey)).size;
  } catch (error) {
    console.error("Could not count finish-later requests", error instanceof Error ? error.name : "");
    return 0;
  }
}
