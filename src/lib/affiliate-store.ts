import { and, eq, inArray, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import {
  affiliateAgreements,
  affiliatePayouts,
  affiliateTouches,
  boardPosts,
  coaches,
  players,
} from "@/db/schema";
import { getDb } from "@/db";
import {
  AFFILIATE_AGE_GROUPS,
  AFFILIATE_COOKIE,
  AFFILIATE_STATES,
  NEED_VERIFY_CENTS,
  PLAYER_LIVE_MS,
  PLAYER_VERIFY_CENTS,
  affiliateReport,
  canMarkPayoutMonth,
  creatorDigestDelivery,
  digestBody,
  indianaDateKey,
  indianaMonthKey,
  needPayoutDecision,
  parseAffiliateCookie,
  playerIneligibleReason,
  playerPayoutDecision,
  type AffiliateLedgerRow,
  type AffiliateSourceReport,
  type DigestItem,
  type NeedPayoutInput,
  type PlayerPayoutInput,
} from "@/lib/affiliate";

export async function readAffiliateCookie() {
  try {
    const store = await cookies();
    return parseAffiliateCookie(store.get(AFFILIATE_COOKIE)?.value);
  } catch {
    return null;
  }
}

async function sourceHasAgreement(source: string): Promise<boolean> {
  const db = getDb();
  if (!db || !source) return false;
  const [row] = await db
    .select({ source: affiliateAgreements.source })
    .from(affiliateAgreements)
    .where(eq(affiliateAgreements.source, source))
    .limit(1);
  return Boolean(row);
}

export async function recordAffiliateAgreement(input: {
  source: string;
  signedBy: string;
  note: string;
}): Promise<{ ok: true } | { ok: false }> {
  const db = getDb();
  const source = input.source.trim();
  const signedBy = input.signedBy.trim();
  if (!db || source.length < 2 || signedBy.length < 2) return { ok: false };
  await db
    .insert(affiliateAgreements)
    .values({
      source,
      signedAt: new Date(),
      signedBy,
      note: input.note.trim().slice(0, 400),
    })
    .onConflictDoUpdate({
      target: affiliateAgreements.source,
      set: { signedAt: new Date(), signedBy, note: input.note.trim().slice(0, 400) },
    });
  return { ok: true };
}

export async function loadAffiliateAgreements(): Promise<{ source: string; signedAt: Date; signedBy: string }[]> {
  const db = getDb();
  if (!db) return [];
  return db
    .select({
      source: affiliateAgreements.source,
      signedAt: affiliateAgreements.signedAt,
      signedBy: affiliateAgreements.signedBy,
    })
    .from(affiliateAgreements);
}

function deletedReason(input: PlayerPayoutInput): string | null {
  const named = playerIneligibleReason(input);
  if (named) return named;
  const day14 = input.createdAt.getTime() + PLAYER_LIVE_MS;
  if (input.deletedAt && input.deletedAt.getTime() < day14) return "deleted";
  return null;
}

/** Copy the first-touch cookie onto a new player listing. No cookie means unattributed. */
export async function persistPlayerAffiliate(input: {
  playerId: string;
  parentId: string;
  state: string;
  ageGroup: string;
  birthYear: number | null;
  county: string;
  adminTest: boolean;
  createdAt: Date;
  fallbackTouch?: { source: string; medium: "affiliate"; campaign: string; landedAt: string } | null;
}): Promise<void> {
  try {
    const touch = (await readAffiliateCookie()) ?? input.fallbackTouch ?? null;
    if (!touch) return;
    const db = getDb();
    if (!db) return;
    const siblings = await db
      .select({
        id: players.id,
        birthYear: players.birthYear,
        ageGroup: players.ageGroup,
        state: players.state,
        county: players.county,
        createdAt: players.createdAt,
        deletedAt: players.deletedAt,
        adminTest: players.adminTest,
      })
      .from(players)
      .where(eq(players.parentId, input.parentId));
    const duplicate = siblings.some(
      (other) =>
        other.id !== input.playerId &&
        !other.deletedAt &&
        !other.adminTest &&
        other.birthYear === input.birthYear &&
        other.ageGroup === input.ageGroup &&
        other.state === input.state &&
        other.county.toLowerCase() === input.county.toLowerCase() &&
        other.createdAt < input.createdAt,
    );
    const extraPlayer = siblings.some(
      (other) =>
        other.id !== input.playerId &&
        !other.adminTest &&
        other.createdAt < input.createdAt &&
        AFFILIATE_AGE_GROUPS.includes(other.ageGroup as (typeof AFFILIATE_AGE_GROUPS)[number]) &&
        AFFILIATE_STATES.includes(other.state.trim().toUpperCase() as (typeof AFFILIATE_STATES)[number]),
    );
    const agreementSigned = await sourceHasAgreement(touch.source);
    const payoutInput: PlayerPayoutInput = {
      state: input.state,
      ageGroup: input.ageGroup,
      test: input.adminTest,
      duplicate,
      extraPlayer,
      agreementSigned,
      createdAt: input.createdAt,
      deletedAt: null,
      alreadyVerified: false,
    };
    const now = new Date();
    const decision = playerPayoutDecision(payoutInput, now);
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: affiliateTouches.id })
        .from(affiliateTouches)
        .where(eq(affiliateTouches.playerId, input.playerId))
        .limit(1);
      if (existing) return;
      const [created] = await tx
        .insert(affiliateTouches)
        .values({
          playerId: input.playerId,
          source: touch.source,
          medium: touch.medium,
          campaign: touch.campaign,
          landedAt: new Date(touch.landedAt),
        })
        .returning({ id: affiliateTouches.id });
      if (!created) return;
      await tx.insert(affiliatePayouts).values({
        touchId: created.id,
        playerId: input.playerId,
        kind: "player",
        amountCents: PLAYER_VERIFY_CENTS,
        state: input.state,
        ageGroup: input.ageGroup,
        verifiedAt: decision === "verified" ? now : null,
        ineligibleReason: decision === "ineligible" ? deletedReason(payoutInput) : null,
      });
    });
  } catch (error) {
    console.error("Could not store player affiliate attribution", error instanceof Error ? error.name : "");
  }
}

/** Copy the first-touch cookie onto a new coach account. No cookie means unattributed. */
export async function persistCoachAffiliate(coachId: string): Promise<void> {
  try {
    const touch = await readAffiliateCookie();
    if (!touch) return;
    const db = getDb();
    if (!db) return;
    await db
      .insert(affiliateTouches)
      .values({
        coachId,
        source: touch.source,
        medium: touch.medium,
        campaign: touch.campaign,
        landedAt: new Date(touch.landedAt),
      })
      .onConflictDoNothing({ target: affiliateTouches.coachId });
  } catch (error) {
    console.error("Could not store coach affiliate attribution", error instanceof Error ? error.name : "");
  }
}

type NeedRow = {
  id: string;
  coachId: string;
  state: string;
  ageGroup: string;
  closedAt: Date | null;
  hiddenAt: Date | null;
  removedAt: Date | null;
  closesOn: string;
  endsOn: string;
  coachStatus: string;
  source: string;
  campaign: string;
  touchId: string;
  test: boolean;
};

function needInput(
  row: NeedRow,
  now: Date,
  alreadyVerified: boolean,
  extraNeed = false,
  agreementSigned = true,
): NeedPayoutInput {
  const today = indianaDateKey(now);
  const liveNow =
    row.coachStatus === "approved" &&
    !row.closedAt &&
    !row.hiddenAt &&
    !row.removedAt &&
    row.closesOn >= today &&
    row.endsOn >= today;
  return {
    test: row.test,
    coachApproved: row.coachStatus === "approved",
    liveNow,
    closedAfterPosting: Boolean(row.closedAt) && !row.removedAt && !row.hiddenAt,
    removed: Boolean(row.removedAt),
    hidden: Boolean(row.hiddenAt),
    alreadyVerified,
    extraNeed,
    agreementSigned,
  };
}

/** Write a Need payout once the coach is hand-approved and the Need is or was live. */
export async function settleCoachNeedPayouts(coachId?: string): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const now = new Date();
    const filters = coachId ? eq(affiliateTouches.coachId, coachId) : isNull(affiliateTouches.playerId);
    const rows = await db
      .select({
        id: boardPosts.id,
        coachId: boardPosts.coachId,
        createdAt: boardPosts.createdAt,
        state: boardPosts.state,
        ageGroup: boardPosts.ageGroup,
        closedAt: boardPosts.closedAt,
        hiddenAt: boardPosts.hiddenAt,
        removedAt: boardPosts.removedAt,
        closesOn: boardPosts.closesOn,
        endsOn: boardPosts.endsOn,
        coachStatus: coaches.status,
        fullName: coaches.fullName,
        teamName: coaches.teamName,
        source: affiliateTouches.source,
        campaign: affiliateTouches.campaign,
        touchId: affiliateTouches.id,
        payoutId: affiliatePayouts.id,
        verifiedAt: affiliatePayouts.verifiedAt,
        ineligibleReason: affiliatePayouts.ineligibleReason,
      })
      .from(affiliateTouches)
      .innerJoin(boardPosts, eq(boardPosts.coachId, affiliateTouches.coachId))
      .innerJoin(coaches, eq(coaches.userId, affiliateTouches.coachId))
      .leftJoin(affiliatePayouts, eq(affiliatePayouts.needId, boardPosts.id))
      .where(and(filters, isNull(affiliateTouches.playerId)));
    const claimedNeedCoaches = new Set(
      rows.filter((row) => row.verifiedAt).map((row) => row.coachId),
    );
    const ordered = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const row of ordered) {
      if (!row.touchId) continue;
      const test = /^test\b/i.test(row.fullName.trim()) || /^test\b/i.test(row.teamName.trim());
      const extraNeed = claimedNeedCoaches.has(row.coachId) && !row.verifiedAt;
      const agreementSigned = await sourceHasAgreement(row.source);
      const decision = needPayoutDecision(
        needInput(
          {
            id: row.id,
            coachId: row.coachId,
            state: row.state,
            ageGroup: row.ageGroup,
            closedAt: row.closedAt,
            hiddenAt: row.hiddenAt,
            removedAt: row.removedAt,
            closesOn: row.closesOn,
            endsOn: row.endsOn,
            coachStatus: row.coachStatus,
            source: row.source,
            campaign: row.campaign,
            touchId: row.touchId,
            test,
          },
          now,
          Boolean(row.verifiedAt),
          extraNeed,
          agreementSigned,
        ),
      );
      if (decision === "verified") claimedNeedCoaches.add(row.coachId);
      if (decision === "pending") continue;
      const reason =
        decision === "ineligible"
          ? extraNeed
            ? "extra-need"
            : test
              ? "test"
              : row.removedAt
                ? "removed"
                : "hidden"
          : null;
      if (!row.payoutId) {
        await db
          .insert(affiliatePayouts)
          .values({
            touchId: row.touchId,
            needId: row.id,
            kind: "need",
            amountCents: NEED_VERIFY_CENTS,
            state: row.state,
            ageGroup: row.ageGroup,
            verifiedAt: decision === "verified" ? now : null,
            ineligibleReason: reason,
          })
          .onConflictDoNothing({ target: affiliatePayouts.needId });
        continue;
      }
      if (row.verifiedAt || row.ineligibleReason) continue;
      await db
        .update(affiliatePayouts)
        .set({
          verifiedAt: decision === "verified" ? now : null,
          ineligibleReason: reason,
        })
        .where(eq(affiliatePayouts.id, row.payoutId));
    }
  } catch (error) {
    console.error("Could not settle coach Need payouts", error instanceof Error ? error.name : "");
  }
}

async function settlePlayerPayouts(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const now = new Date();
  const rows = await db
    .select({
      payoutId: affiliatePayouts.id,
      playerId: players.id,
      parentId: players.parentId,
      state: players.state,
      ageGroup: players.ageGroup,
      birthYear: players.birthYear,
      county: players.county,
      adminTest: players.adminTest,
      createdAt: players.createdAt,
      deletedAt: players.deletedAt,
      verifiedAt: affiliatePayouts.verifiedAt,
      ineligibleReason: affiliatePayouts.ineligibleReason,
    })
    .from(affiliatePayouts)
    .innerJoin(players, eq(players.id, affiliatePayouts.playerId))
    .where(and(eq(affiliatePayouts.kind, "player"), isNull(affiliatePayouts.verifiedAt), isNull(affiliatePayouts.ineligibleReason)));
  if (!rows.length) return;
  const parentIds = [...new Set(rows.map((row) => row.parentId))];
  const siblings = await db
    .select({
      id: players.id,
      parentId: players.parentId,
      birthYear: players.birthYear,
      ageGroup: players.ageGroup,
      state: players.state,
      county: players.county,
      createdAt: players.createdAt,
      deletedAt: players.deletedAt,
      adminTest: players.adminTest,
    })
    .from(players)
    .where(inArray(players.parentId, parentIds));
  for (const row of rows) {
    if (!row.playerId) continue;
    const duplicate = siblings.some(
      (other) =>
        other.id !== row.playerId &&
        other.parentId === row.parentId &&
        !other.deletedAt &&
        !other.adminTest &&
        other.birthYear === row.birthYear &&
        other.ageGroup === row.ageGroup &&
        other.state === row.state &&
        other.county.toLowerCase() === row.county.toLowerCase() &&
        other.createdAt < row.createdAt,
    );
    const extraPlayer = siblings.some(
      (other) =>
        other.id !== row.playerId &&
        other.parentId === row.parentId &&
        !other.adminTest &&
        other.createdAt < row.createdAt &&
        AFFILIATE_AGE_GROUPS.includes(other.ageGroup as (typeof AFFILIATE_AGE_GROUPS)[number]) &&
        AFFILIATE_STATES.includes(other.state.trim().toUpperCase() as (typeof AFFILIATE_STATES)[number]),
    );
    const [touch] = await db
      .select({ source: affiliateTouches.source })
      .from(affiliatePayouts)
      .innerJoin(affiliateTouches, eq(affiliateTouches.id, affiliatePayouts.touchId))
      .where(eq(affiliatePayouts.id, row.payoutId))
      .limit(1);
    const agreementSigned = await sourceHasAgreement(touch?.source ?? "");
    const payoutInput: PlayerPayoutInput = {
      state: row.state,
      ageGroup: row.ageGroup,
      test: row.adminTest,
      duplicate,
      extraPlayer,
      agreementSigned,
      createdAt: row.createdAt,
      deletedAt: row.deletedAt,
      alreadyVerified: false,
    };
    const decision = playerPayoutDecision(payoutInput, now);
    if (decision === "pending") continue;
    await db
      .update(affiliatePayouts)
      .set({
        verifiedAt: decision === "verified" ? now : null,
        ineligibleReason: decision === "ineligible" ? deletedReason(payoutInput) : null,
      })
      .where(and(eq(affiliatePayouts.id, row.payoutId), isNull(affiliatePayouts.verifiedAt)));
  }
}

export type AffiliateAdminData = {
  reports: AffiliateSourceReport[];
  digests: { source: string; body: string; delivery: ReturnType<typeof creatorDigestDelivery> }[];
  priorMonth: string;
};

export async function loadAffiliateAdmin(now = new Date()): Promise<AffiliateAdminData | null> {
  const db = getDb();
  if (!db) return null;
  await settlePlayerPayouts();
  await settleCoachNeedPayouts();
  const [playerRows, needRows, coachRows] = await Promise.all([
    db
      .select({
        source: affiliateTouches.source,
        campaign: affiliateTouches.campaign,
        state: affiliatePayouts.state,
        ageGroup: affiliatePayouts.ageGroup,
        amountCents: affiliatePayouts.amountCents,
        verifiedAt: affiliatePayouts.verifiedAt,
        ineligibleReason: affiliatePayouts.ineligibleReason,
        paidAt: affiliatePayouts.paidAt,
        payoutMonth: affiliatePayouts.payoutMonth,
        createdAt: affiliatePayouts.createdAt,
      })
      .from(affiliatePayouts)
      .innerJoin(affiliateTouches, eq(affiliateTouches.id, affiliatePayouts.touchId))
      .where(eq(affiliatePayouts.kind, "player")),
    db
      .select({
        source: affiliateTouches.source,
        campaign: affiliateTouches.campaign,
        state: affiliatePayouts.state,
        ageGroup: affiliatePayouts.ageGroup,
        amountCents: affiliatePayouts.amountCents,
        verifiedAt: affiliatePayouts.verifiedAt,
        ineligibleReason: affiliatePayouts.ineligibleReason,
        paidAt: affiliatePayouts.paidAt,
        payoutMonth: affiliatePayouts.payoutMonth,
        createdAt: affiliatePayouts.createdAt,
      })
      .from(affiliatePayouts)
      .innerJoin(affiliateTouches, eq(affiliateTouches.id, affiliatePayouts.touchId))
      .where(eq(affiliatePayouts.kind, "need")),
    db
      .select({ source: affiliateTouches.source, campaign: affiliateTouches.campaign })
      .from(affiliateTouches)
      .where(isNull(affiliateTouches.playerId)),
  ]);
  const toLedger = (
    row: (typeof playerRows)[number],
    kind: "player" | "need",
  ): AffiliateLedgerRow => ({
    source: row.source,
    campaign: row.campaign,
    kind,
    status: row.verifiedAt ? "verified" : row.ineligibleReason ? "ineligible" : "pending",
    amountCents: row.amountCents,
    paid: Boolean(row.paidAt),
    payoutMonth: row.payoutMonth,
    state: row.state ?? "",
    ageGroup: row.ageGroup ?? "",
    createdAt: row.createdAt,
    verifiedAt: row.verifiedAt,
  });
  const playersLedger = playerRows.map((row) => toLedger(row, "player"));
  const needsLedger = needRows.map((row) => toLedger(row, "need"));
  const reports = affiliateReport({
    players: playersLedger,
    needs: needsLedger,
    coaches: coachRows,
  });
  const today = indianaDateKey(now);
  const digests = reports.map((report) => {
    const items: DigestItem[] = [];
    for (const row of playersLedger) {
      if (row.source !== report.source) continue;
      if (indianaDateKey(row.createdAt) === today) {
        items.push({
          source: row.source,
          kind: "player_signup",
          on: today,
          state: row.state,
          ageGroup: row.ageGroup,
        });
      }
      if (row.verifiedAt && indianaDateKey(row.verifiedAt) === today) {
        items.push({
          source: row.source,
          kind: "player_verified",
          on: today,
          state: row.state,
          ageGroup: row.ageGroup,
        });
      }
    }
    for (const row of needsLedger) {
      if (row.source !== report.source || !row.verifiedAt) continue;
      if (indianaDateKey(row.verifiedAt) === today) {
        items.push({
          source: row.source,
          kind: "need_live",
          on: today,
          state: row.state,
          ageGroup: row.ageGroup,
        });
      }
    }
    const body = digestBody(report.source, items);
    return { source: report.source, body, delivery: creatorDigestDelivery(body) };
  });
  return { reports, digests, priorMonth: priorPayoutMonth(now) };
}

function priorPayoutMonth(now: Date): string {
  const current = indianaMonthKey(now);
  const [year, month] = current.split("-").map(Number);
  const previous = month === 1 ? { year: (year ?? 2026) - 1, month: 12 } : { year, month: (month ?? 1) - 1 };
  return `${previous.year}-${String(previous.month).padStart(2, "0")}`;
}

export async function markAffiliateMonthPaid(
  source: string,
  month: string,
  now = new Date(),
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (!canMarkPayoutMonth(month, now)) {
    return { ok: false, error: "That month is not finished yet." };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  await settlePlayerPayouts();
  await settleCoachNeedPayouts();
  const rows = await db
    .select({
      id: affiliatePayouts.id,
      verifiedAt: affiliatePayouts.verifiedAt,
      paidAt: affiliatePayouts.paidAt,
      source: affiliateTouches.source,
    })
    .from(affiliatePayouts)
    .innerJoin(affiliateTouches, eq(affiliateTouches.id, affiliatePayouts.touchId));
  const ids = rows
    .filter((row) => row.source === source && row.verifiedAt && !row.paidAt && indianaMonthKey(row.verifiedAt) === month)
    .map((row) => row.id);
  if (!ids.length) return { ok: true, count: 0 };
  for (const id of ids) {
    await db
      .update(affiliatePayouts)
      .set({ paidAt: now, payoutMonth: month })
      .where(and(eq(affiliatePayouts.id, id), isNull(affiliatePayouts.paidAt)));
  }
  return { ok: true, count: ids.length };
}
