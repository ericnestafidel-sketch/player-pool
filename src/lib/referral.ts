import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  boardPosts,
  coaches,
  needApplications,
  players,
  referralCredits,
  referralEvents,
  referralHolds,
  subscriptions,
  users,
} from "@/db/schema";
import { getDb, type Database } from "@/db";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { siteOrigin } from "@/lib/launch";
import { sendCoachEmailOutcome } from "@/lib/new-player-alert";
import { currentSeason } from "@/lib/seasons";
import {
  CREDIT_EARNED_TEXT,
  SUBSTITUTE_CREDIT_TEXT,
  assignedExpiresAt,
  coachReferralsEnabled,
  CREDIT_CAP,
  creditIsDue,
  decideAssign,
  decideHoldResolution,
  decideHoldStart,
  decideLinkAttribution,
  decideManualAttribution,
  decideRedeem,
  decideRevoke,
  giftPath,
  invitePath,
  inviteShareText,
  normalizeEmail,
  paidPlansLaunchedAt,
  paidPlansLive,
  planRewardCredits,
  promoteCreditId,
  randomOpaqueCode,
  receivedFoundingStatus,
  referralReviewFlags,
  reviewFlagLabels,
  SHARE_MEASUREMENT_NOTE,
  unassignedExpiresAt,
  capFilledAt,
  foundingSpotsRemaining,
  type CreditKind,
  type CreditStatus,
  type InviteTouch,
} from "@/lib/referral-rules";

const referrerCoach = alias(coaches, "referrer_coach");
const referrerUser = alias(users, "referrer_user");
const referredCoachRow = alias(coaches, "referred_coach");

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

type AuditInput = {
  type: string;
  at: Date;
  actorType: "system" | "coach" | "admin";
  actorId?: string | null;
  referrerCoachId?: string | null;
  referredCoachId?: string | null;
  creditId?: string | null;
  needId?: string | null;
  detail?: Record<string, string | number | boolean | null>;
};

export async function writeReferralAudit(tx: Tx, event: AuditInput): Promise<void> {
  await tx.insert(referralEvents).values({
    eventType: event.type,
    actorType: event.actorType,
    actorId: event.actorId ?? null,
    referrerCoachId: event.referrerCoachId ?? null,
    referredCoachId: event.referredCoachId ?? null,
    creditId: event.creditId ?? null,
    needId: event.needId ?? null,
    detail: event.detail ?? {},
    createdAt: event.at,
  });
}

async function referrerByCode(tx: Tx, code: string) {
  const [row] = await tx
    .select({ id: coaches.userId, status: coaches.status, email: users.email })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(eq(coaches.inviteCode, code))
    .limit(1);
  return row ?? null;
}

export async function planLinkAttribution(
  tx: Tx,
  input: {
    cookie: InviteTouch | null;
    applicantUserId: string;
    applicantEmail: string;
    now: Date;
    existingCoachCreatedAt: Date | null;
    alreadyAttributed: boolean;
  },
): Promise<{
  columns: {
    referredByCoachId: string;
    referralSource: "link";
    referralAttributedAt: Date;
    referralLandedAt: Date;
  } | null;
  audit: AuditInput | null;
}> {
  const referrer = input.cookie ? await referrerByCode(tx, input.cookie.code) : null;
  const decision = decideLinkAttribution({
    now: input.now,
    cookie: input.cookie,
    referrer,
    applicantUserId: input.applicantUserId,
    applicantEmail: input.applicantEmail,
    existingCoachCreatedAt: input.existingCoachCreatedAt,
    alreadyAttributed: input.alreadyAttributed,
  });
  if (!decision.ok) {
    if (decision.reason === "missing") return { columns: null, audit: null };
    return {
      columns: null,
      audit: {
        type: "attribution_rejected",
        at: input.now,
        actorType: "system",
        actorId: null,
        referrerCoachId: referrer?.id ?? null,
        referredCoachId: input.applicantUserId,
        detail: { reason: decision.reason, source: "link" },
      },
    };
  }
  return {
    columns: {
      referredByCoachId: decision.referrerId,
      referralSource: "link",
      referralAttributedAt: input.now,
      referralLandedAt: decision.landedAt,
    },
    audit: {
      type: "attribution_set",
      at: input.now,
      actorType: "system",
      referrerCoachId: decision.referrerId,
      referredCoachId: input.applicantUserId,
      detail: { source: "link" },
    },
  };
}

async function bankedCount(tx: Tx, ownerId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(referralCredits)
    .where(and(eq(referralCredits.ownerCoachId, ownerId), eq(referralCredits.status, "banked")));
  return Number(row?.total ?? 0);
}

async function lockCoach(tx: Tx, coachId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(52053, hashtext(${coachId}))`);
}

export async function ensureInviteCode(tx: Tx, coachId: string, now: Date): Promise<string | null> {
  const [existing] = await tx
    .select({ code: coaches.inviteCode, status: coaches.status })
    .from(coaches)
    .where(eq(coaches.userId, coachId))
    .limit(1);
  if (!existing || existing.status !== "approved") return null;
  if (existing.code) return existing.code;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = randomOpaqueCode(10);
    const [taken] = await tx
      .select({ id: coaches.userId })
      .from(coaches)
      .where(eq(coaches.inviteCode, code))
      .limit(1);
    if (taken) continue;
    const [issued] = await tx
      .update(coaches)
      .set({ inviteCode: code, inviteIssuedAt: now })
      .where(and(eq(coaches.userId, coachId), isNull(coaches.inviteCode)))
      .returning({ code: coaches.inviteCode });
    if (issued?.code) {
      await writeReferralAudit(tx, {
        type: "link_issued",
        at: now,
        actorType: "system",
        referredCoachId: coachId,
        detail: { code: issued.code },
      });
      return issued.code;
    }
    const [again] = await tx
      .select({ code: coaches.inviteCode })
      .from(coaches)
      .where(eq(coaches.userId, coachId))
      .limit(1);
    return again?.code ?? null;
  }
  return null;
}

export async function afterCoachStatusChange(
  tx: Tx,
  input: { coachId: string; status: "approved" | "denied" | "suspended"; adminId: string; now: Date },
): Promise<void> {
  if (input.status === "approved") {
    await ensureInviteCode(tx, input.coachId, input.now);
    const [coach] = await tx
      .select({ referrer: coaches.referredByCoachId })
      .from(coaches)
      .where(eq(coaches.userId, input.coachId))
      .limit(1);
    if (coach?.referrer) {
      await writeReferralAudit(tx, {
        type: "coach_approved",
        at: input.now,
        actorType: "admin",
        actorId: input.adminId,
        referrerCoachId: coach.referrer,
        referredCoachId: input.coachId,
        detail: {},
      });
    }
    return;
  }
  await revokeUnassignedCredits(tx, input.coachId, input.adminId, input.now, "coach_removed");
}

async function revokeUnassignedCredits(
  tx: Tx,
  ownerId: string,
  actorId: string,
  now: Date,
  cause: "admin" | "coach_removed",
  reason = "Referring coach was removed before the credit was given to a family.",
): Promise<void> {
  const rows = await tx
    .select({
      id: referralCredits.id,
      status: referralCredits.status,
      referredCoachId: referralCredits.referredCoachId,
      kind: referralCredits.kind,
    })
    .from(referralCredits)
    .where(eq(referralCredits.ownerCoachId, ownerId));
  for (const row of rows) {
    const decision = decideRevoke({
      status: row.status as CreditStatus,
      cause,
      reason,
    });
    if (!decision.ok) continue;
    const [updated] = await tx
      .update(referralCredits)
      .set({ status: "revoked", revokedAt: now, revokedBy: actorId, revokeReason: reason })
      .where(and(eq(referralCredits.id, row.id), inArray(referralCredits.status, ["banked", "pending_cap"])))
      .returning({ id: referralCredits.id });
    if (!updated) continue;
    await writeReferralAudit(tx, {
      type: "credit_revoked",
      at: now,
      actorType: cause === "admin" ? "admin" : "system",
      actorId,
      referredCoachId: row.referredCoachId,
      creditId: row.id,
      detail: { reason, kind: row.kind, cause },
    });
  }
}

async function promoteIfRoom(tx: Tx, ownerId: string, now: Date): Promise<void> {
  const rows = await tx
    .select({
      id: referralCredits.id,
      status: referralCredits.status,
      createdAt: referralCredits.createdAt,
      referredCoachId: referralCredits.referredCoachId,
      kind: referralCredits.kind,
    })
    .from(referralCredits)
    .where(eq(referralCredits.ownerCoachId, ownerId));
  const banked = rows.filter((row) => row.status === "banked").length;
  if (banked >= CREDIT_CAP) return;
  const nextId = promoteCreditId(
    rows.map((row) => ({ id: row.id, status: row.status as CreditStatus, createdAtMs: row.createdAt.getTime() })),
  );
  if (!nextId) return;
  const launch = paidPlansLaunchedAt();
  const [promoted] = await tx
    .update(referralCredits)
    .set({ status: "banked", bankedAt: now, expiresAt: unassignedExpiresAt(launch) })
    .where(and(eq(referralCredits.id, nextId), eq(referralCredits.status, "pending_cap")))
    .returning({
      id: referralCredits.id,
      referredCoachId: referralCredits.referredCoachId,
      kind: referralCredits.kind,
    });
  if (!promoted) return;
  await writeReferralAudit(tx, {
    type: "credit_banked",
    at: now,
    actorType: "system",
    referredCoachId: promoted.referredCoachId,
    creditId: promoted.id,
    detail: { kind: promoted.kind, from: "pending_cap" },
  });
}

async function clearHold(
  tx: Tx,
  hold: { id: string; referredCoachId: string; needId: string },
  reason: "seven_days" | "first_application",
  now: Date,
): Promise<void> {
  await lockCoach(tx, hold.referredCoachId);
  const [fresh] = await tx
    .select({ status: referralHolds.status })
    .from(referralHolds)
    .where(eq(referralHolds.id, hold.id))
    .limit(1);
  if (!fresh || fresh.status !== "holding") return;
  const [referred] = await tx
    .select({
      referrer: coaches.referredByCoachId,
      foundingCoach: coaches.foundingCoach,
      foundingNumber: coaches.foundingNumber,
      status: coaches.status,
    })
    .from(coaches)
    .where(eq(coaches.userId, hold.referredCoachId))
    .limit(1);
  if (!referred?.referrer || referred.status !== "approved") {
    await tx
      .update(referralHolds)
      .set({ status: "void", voidedAt: now })
      .where(eq(referralHolds.id, hold.id));
    await writeReferralAudit(tx, {
      type: "hold_voided",
      at: now,
      actorType: "system",
      referredCoachId: hold.referredCoachId,
      needId: hold.needId,
      detail: { reason: "referred_not_approved" },
    });
    return;
  }
  const [referrer] = await tx
    .select({ status: coaches.status })
    .from(coaches)
    .where(eq(coaches.userId, referred.referrer))
    .limit(1);
  await tx
    .update(referralHolds)
    .set({ status: "cleared", clearReason: reason, clearedAt: now })
    .where(and(eq(referralHolds.id, hold.id), eq(referralHolds.status, "holding")));
  await writeReferralAudit(tx, {
    type: "hold_cleared",
    at: now,
    actorType: "system",
    referrerCoachId: referred.referrer,
    referredCoachId: hold.referredCoachId,
    needId: hold.needId,
    detail: { reason },
  });
  const launch = paidPlansLaunchedAt();
  const planned = planRewardCredits({
    referrerActive: referrer?.status === "approved",
    referredFounding: receivedFoundingStatus(referred.foundingCoach, referred.foundingNumber),
    referrerBankedCount: await bankedCount(tx, referred.referrer),
    referredBankedCount: await bankedCount(tx, hold.referredCoachId),
    launchAt: launch,
  });
  for (const credit of planned) {
    const ownerId = credit.owner === "referrer" ? referred.referrer : hold.referredCoachId;
    const [inserted] = await tx
      .insert(referralCredits)
      .values({
        ownerCoachId: ownerId,
        kind: credit.kind,
        referredCoachId: hold.referredCoachId,
        needId: hold.needId,
        status: credit.status,
        bankedAt: credit.status === "banked" ? now : null,
        expiresAt: credit.expiresAt,
        createdAt: now,
      })
      .returning({ id: referralCredits.id });
    if (!inserted) continue;
    await writeReferralAudit(tx, {
      type: credit.status === "banked" ? "credit_banked" : "credit_deferred",
      at: now,
      actorType: "system",
      referrerCoachId: referred.referrer,
      referredCoachId: hold.referredCoachId,
      creditId: inserted.id,
      needId: hold.needId,
      detail: { kind: credit.kind, status: credit.status },
    });
  }
}

async function loadNeedTiming(tx: Tx, needId: string): Promise<{ endedAt: Date | null; coachId: string } | null> {
  const [post] = await tx
    .select({
      coachId: boardPosts.coachId,
      closedAt: boardPosts.closedAt,
      removedAt: boardPosts.removedAt,
      hiddenAt: boardPosts.hiddenAt,
    })
    .from(boardPosts)
    .where(eq(boardPosts.id, needId))
    .limit(1);
  if (!post) return null;
  const times = [post.closedAt, post.removedAt, post.hiddenAt].filter((value): value is Date => value instanceof Date);
  const endedAt = times.length === 0 ? null : new Date(Math.min(...times.map((value) => value.getTime())));
  return { endedAt, coachId: post.coachId };
}

async function firstApplicationAt(tx: Tx, needId: string): Promise<Date | null> {
  const [row] = await tx
    .select({ createdAt: needApplications.createdAt })
    .from(needApplications)
    .where(eq(needApplications.postId, needId))
    .orderBy(asc(needApplications.createdAt))
    .limit(1);
  return row?.createdAt ?? null;
}

async function resolveHoldingNeed(tx: Tx, needId: string, now: Date): Promise<void> {
  const [hold] = await tx
    .select({
      id: referralHolds.id,
      referredCoachId: referralHolds.referredCoachId,
      needId: referralHolds.needId,
      postedAt: referralHolds.postedAt,
      status: referralHolds.status,
    })
    .from(referralHolds)
    .where(and(eq(referralHolds.needId, needId), eq(referralHolds.status, "holding")))
    .limit(1);
  if (!hold) return;
  const timing = await loadNeedTiming(tx, needId);
  const decision = decideHoldResolution({
    status: "holding",
    postedAt: hold.postedAt,
    endedAt: timing?.endedAt ?? null,
    now,
    applicationAt: await firstApplicationAt(tx, needId),
  });
  if (decision.action === "clear") {
    await clearHold(tx, hold, decision.reason, now);
    return;
  }
  if (decision.action === "void") {
    await tx
      .update(referralHolds)
      .set({ status: "void", voidedAt: now })
      .where(and(eq(referralHolds.id, hold.id), eq(referralHolds.status, "holding")));
    await writeReferralAudit(tx, {
      type: "hold_voided",
      at: now,
      actorType: "system",
      referredCoachId: hold.referredCoachId,
      needId,
      detail: { reason: "need_ended_inside_hold" },
    });
  }
}

export async function noteReferralNeedPosted(coachId: string, needId: string, postedAt = new Date()): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db.transaction(async (tx) => {
      const [coach] = await tx
        .select({
          status: coaches.status,
          referrer: coaches.referredByCoachId,
        })
        .from(coaches)
        .where(eq(coaches.userId, coachId))
        .limit(1);
      const holds = await tx
        .select({ status: referralHolds.status })
        .from(referralHolds)
        .where(eq(referralHolds.referredCoachId, coachId));
      const decision = decideHoldStart({
        attributed: Boolean(coach?.referrer),
        approved: coach?.status === "approved",
        clearedAlready: holds.some((hold) => hold.status === "cleared"),
        holding: holds.some((hold) => hold.status === "holding"),
      });
      if (decision.action !== "start" || !coach?.referrer) return;
      await tx.insert(referralHolds).values({
        referredCoachId: coachId,
        needId,
        postedAt,
        status: "holding",
      });
      await writeReferralAudit(tx, {
        type: "first_need_posted",
        at: postedAt,
        actorType: "coach",
        actorId: coachId,
        referrerCoachId: coach.referrer,
        referredCoachId: coachId,
        needId,
        detail: {},
      });
    });
  } catch (error) {
    console.error("Could not open a referral hold", error instanceof Error ? error.name : "");
  }
}

export async function noteReferralNeedEnded(needId: string, now = new Date()): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db.transaction(async (tx) => {
      await resolveHoldingNeed(tx, needId, now);
    });
  } catch (error) {
    console.error("Could not update a referral hold", error instanceof Error ? error.name : "");
  }
}

export async function noteReferralApplication(postId: string, parentId: string, now = new Date()): Promise<void> {
  const db = getDb();
  if (!db || !postId || !parentId) return;
  try {
    await db.transaction(async (tx) => {
      await tx.insert(needApplications).values({ postId, parentId, createdAt: now });
      await resolveHoldingNeed(tx, postId, now);
    });
  } catch (error) {
    console.error("Could not record a Need application", error instanceof Error ? error.name : "");
  }
}

async function expireDueCredits(tx: Tx, now: Date): Promise<number> {
  const launch = paidPlansLaunchedAt();
  const computed = unassignedExpiresAt(launch);
  if (computed && computed.getTime() <= now.getTime()) {
    await tx
      .update(referralCredits)
      .set({ expiresAt: computed })
      .where(and(isNull(referralCredits.expiresAt), inArray(referralCredits.status, ["banked", "pending_cap"])));
  } else if (computed) {
    await tx
      .update(referralCredits)
      .set({ expiresAt: computed })
      .where(and(isNull(referralCredits.expiresAt), inArray(referralCredits.status, ["banked", "pending_cap"])));
  }
  const rows = await tx
    .select({
      id: referralCredits.id,
      status: referralCredits.status,
      expiresAt: referralCredits.expiresAt,
      ownerCoachId: referralCredits.ownerCoachId,
      referredCoachId: referralCredits.referredCoachId,
      kind: referralCredits.kind,
    })
    .from(referralCredits)
    .where(inArray(referralCredits.status, ["banked", "pending_cap", "assigned"]));
  let expired = 0;
  const owners = new Set<string>();
  for (const row of rows) {
    if (!creditIsDue({ status: row.status as CreditStatus, expiresAt: row.expiresAt, now })) continue;
    const [updated] = await tx
      .update(referralCredits)
      .set({ status: "expired", expiresAt: row.expiresAt })
      .where(and(eq(referralCredits.id, row.id), eq(referralCredits.status, row.status)))
      .returning({ id: referralCredits.id });
    if (!updated) continue;
    expired += 1;
    if (row.status === "banked") owners.add(row.ownerCoachId);
    await writeReferralAudit(tx, {
      type: "credit_expired",
      at: now,
      actorType: "system",
      referredCoachId: row.referredCoachId,
      creditId: row.id,
      detail: { kind: row.kind, previous: row.status },
    });
  }
  for (const ownerId of owners) await promoteIfRoom(tx, ownerId, now);
  return expired;
}

async function issueMissingInvites(tx: Tx, now: Date): Promise<number> {
  const missing = await tx
    .select({ id: coaches.userId })
    .from(coaches)
    .where(and(eq(coaches.status, "approved"), isNull(coaches.inviteCode)))
    .limit(100);
  let issued = 0;
  for (const coach of missing) {
    const code = await ensureInviteCode(tx, coach.id, now);
    if (code) issued += 1;
  }
  return issued;
}

export async function sweepReferrals(now = new Date()): Promise<{
  invites: number;
  holds: number;
  expired: number;
  notices: number;
}> {
  const db = getDb();
  const counts = { invites: 0, holds: 0, expired: 0, notices: 0 };
  if (!db) return counts;
  try {
    await db.transaction(async (tx) => {
      counts.invites = await issueMissingInvites(tx, now);
      const holding = await tx
        .select({ needId: referralHolds.needId })
        .from(referralHolds)
        .where(eq(referralHolds.status, "holding"));
      for (const hold of holding) {
        await resolveHoldingNeed(tx, hold.needId, now);
        counts.holds += 1;
      }
      counts.expired = await expireDueCredits(tx, now);
    });
    if (coachReferralsEnabled()) counts.notices = await sendPendingCreditNotices();
  } catch (error) {
    console.error("Referral sweep failed", error instanceof Error ? error.name : "");
  }
  return counts;
}

async function sendPendingCreditNotices(): Promise<number> {
  if (!coachReferralsEnabled()) return 0;
  const db = getDb();
  if (!db) return 0;
  const due = await db
    .select({
      id: referralCredits.id,
      kind: referralCredits.kind,
      ownerCoachId: referralCredits.ownerCoachId,
      email: users.email,
    })
    .from(referralCredits)
    .innerJoin(users, eq(users.id, referralCredits.ownerCoachId))
    .where(and(eq(referralCredits.status, "banked"), isNull(referralCredits.noticeSentAt)))
    .limit(50);
  let sent = 0;
  for (const credit of due) {
    const text = credit.kind === "referred" ? SUBSTITUTE_CREDIT_TEXT : CREDIT_EARNED_TEXT;
    const outcome = await sendCoachEmailOutcome(credit.email, {
      subject: "You earned a free parent-season credit",
      text: `${text}\n\nThe Player Pool team`,
    });
    if (outcome !== "sent") continue;
    await db
      .update(referralCredits)
      .set({ noticeSentAt: new Date() })
      .where(and(eq(referralCredits.id, credit.id), isNull(referralCredits.noticeSentAt)));
    sent += 1;
  }
  return sent;
}

export type InviteCardCredit = {
  id: string;
  kind: CreditKind;
  status: string;
  giftPath: string | null;
  assignedEmail: string | null;
};

export async function loadInviteCard(coachId: string): Promise<{
  link: string;
  shareText: string;
  spotsRemaining: number;
  joinedCount: number;
  credits: InviteCardCredit[];
} | null> {
  const db = getDb();
  if (!db) return null;
  let [coach] = await db
    .select({ code: coaches.inviteCode, status: coaches.status })
    .from(coaches)
    .where(eq(coaches.userId, coachId))
    .limit(1);
  if (!coach || coach.status !== "approved") return null;
  if (!coach.code) {
    await db.transaction(async (tx) => {
      await ensureInviteCode(tx, coachId, new Date());
    });
    const [issued] = await db
      .select({ code: coaches.inviteCode, status: coaches.status })
      .from(coaches)
      .where(eq(coaches.userId, coachId))
      .limit(1);
    coach = issued;
  }
  if (!coach?.code) return null;
  const origin = siteOrigin();
  const link = `${origin}${invitePath(coach.code)}`;
  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(coaches)
    .where(and(eq(coaches.referredByCoachId, coachId), eq(coaches.status, "approved")));
  const [foundingRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(coaches)
    .where(eq(coaches.foundingCoach, true));
  const credits = await db
    .select({
      id: referralCredits.id,
      kind: referralCredits.kind,
      status: referralCredits.status,
      giftCode: referralCredits.giftCode,
      assignedEmail: referralCredits.assignedEmail,
    })
    .from(referralCredits)
    .where(eq(referralCredits.ownerCoachId, coachId))
    .orderBy(desc(referralCredits.createdAt));
  return {
    link,
    shareText: inviteShareText(link),
    spotsRemaining: Math.max(0, FOUNDING_COACH_LIMIT - Number(foundingRow?.total ?? 0)),
    joinedCount: Number(countRow?.total ?? 0),
    credits: credits.map((credit) => ({
      id: credit.id,
      kind: credit.kind === "referred" ? "referred" : "referrer",
      status: credit.status,
      giftPath: credit.giftCode ? `${origin}${giftPath(credit.giftCode)}` : null,
      assignedEmail: credit.assignedEmail,
    })),
  };
}

export async function recordInviteCopy(coachId: string, kind: "link" | "message"): Promise<void> {
  if (!coachReferralsEnabled()) return;
  const db = getDb();
  if (!db) return;
  const now = new Date();
  await db.insert(referralEvents).values({
    eventType: kind === "link" ? "copy_link" : "copy_message",
    actorType: "coach",
    actorId: coachId,
    referredCoachId: coachId,
    detail: {},
    createdAt: now,
  });
}

async function ownedBankedCredit(tx: Tx, coachId: string, creditId: string) {
  const [credit] = await tx
    .select({
      id: referralCredits.id,
      status: referralCredits.status,
      ownerCoachId: referralCredits.ownerCoachId,
      referredCoachId: referralCredits.referredCoachId,
      kind: referralCredits.kind,
      giftCode: referralCredits.giftCode,
    })
    .from(referralCredits)
    .where(and(eq(referralCredits.id, creditId), eq(referralCredits.ownerCoachId, coachId)))
    .limit(1);
  return credit ?? null;
}

export async function assignCreditByEmail(
  coachId: string,
  creditId: string,
  email: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = new Date();
  const normalized = normalizeEmail(email);
  if (!normalized) return { ok: false, error: "Enter the parent's email address." };
  try {
    return await db.transaction(async (tx) => {
      const credit = await ownedBankedCredit(tx, coachId, creditId);
      if (!credit) return { ok: false, error: "That credit is not available." };
      const decision = decideAssign({ status: credit.status as CreditStatus, via: "email", email: normalized, now });
      if (!decision.ok) return { ok: false, error: "That credit can no longer be given." };
      await tx
        .update(referralCredits)
        .set({
          status: "assigned",
          assignedAt: now,
          assignedEmail: decision.email,
          assignedVia: "email",
          expiresAt: decision.expiresAt,
        })
        .where(and(eq(referralCredits.id, credit.id), eq(referralCredits.status, "banked")));
      await writeReferralAudit(tx, {
        type: "credit_assigned",
        at: now,
        actorType: "coach",
        actorId: coachId,
        referredCoachId: credit.referredCoachId,
        creditId: credit.id,
        detail: { via: "email", email: decision.email },
      });
      await promoteIfRoom(tx, coachId, now);
      return { ok: true as const, email: decision.email };
    }).then(async (result) => {
      if (!result.ok) return result;
      if (coachReferralsEnabled() && result.email) {
        await sendCoachEmailOutcome(result.email, {
          subject: "A free season listing credit on Player Pool",
          text: [
            "A coach gave your family a free season listing on Player Pool.",
            "",
            "One player, one season, redeemable when paid listings launch. No cash value, and it cannot be sold or exchanged for cash.",
            "",
            "Create a parent account with this email address, then list your player. The credit stays on this email until paid listings launch. If you list during the free launch, the credit waits for the first paid season.",
            "",
            "The Player Pool team",
          ].join("\n"),
        });
      }
      return { ok: true as const };
    });
  } catch (error) {
    console.error("Could not assign a referral credit", error instanceof Error ? error.name : "");
    return { ok: false, error: "That credit could not be given." };
  }
}

export async function assignCreditByGiftLink(
  coachId: string,
  creditId: string,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      const credit = await ownedBankedCredit(tx, coachId, creditId);
      if (!credit) return { ok: false, error: "That credit is not available." };
      const decision = decideAssign({ status: credit.status as CreditStatus, via: "gift_link", email: null, now });
      if (!decision.ok) return { ok: false, error: "That credit can no longer be given." };
      let code = credit.giftCode;
      if (!code) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          const next = randomOpaqueCode(12);
          const [taken] = await tx
            .select({ id: referralCredits.id })
            .from(referralCredits)
            .where(eq(referralCredits.giftCode, next))
            .limit(1);
          if (!taken) {
            code = next;
            break;
          }
        }
      }
      if (!code) return { ok: false, error: "That credit could not be given." };
      await tx
        .update(referralCredits)
        .set({
          status: "assigned",
          assignedAt: now,
          assignedVia: "gift_link",
          giftCode: code,
          expiresAt: assignedExpiresAt(now),
        })
        .where(and(eq(referralCredits.id, credit.id), eq(referralCredits.status, "banked")));
      await writeReferralAudit(tx, {
        type: "credit_assigned",
        at: now,
        actorType: "coach",
        actorId: coachId,
        referredCoachId: credit.referredCoachId,
        creditId: credit.id,
        detail: { via: "gift_link" },
      });
      await promoteIfRoom(tx, coachId, now);
      return { ok: true as const, path: `${siteOrigin()}${giftPath(code)}` };
    });
  } catch (error) {
    console.error("Could not create a gift link", error instanceof Error ? error.name : "");
    return { ok: false, error: "That credit could not be given." };
  }
}

export async function redeemReferralCredit(input: {
  parentId: string;
  parentEmail: string;
  playerId: string;
  giftCode?: string | null;
  creditId?: string | null;
  now?: Date;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = input.now ?? new Date();
  if (!paidPlansLive(now)) {
    return { ok: false, error: "Paid listings are not open yet. This credit stays banked for the first paid season." };
  }
  const email = normalizeEmail(input.parentEmail);
  const giftCode = input.giftCode?.trim().toLowerCase() || null;
  try {
    return await db.transaction(async (tx) => {
      const [player] = await tx
        .select({ id: players.id, parentId: players.parentId, deletedAt: players.deletedAt })
        .from(players)
        .where(eq(players.id, input.playerId))
        .limit(1);
      if (!player || player.deletedAt || player.parentId !== input.parentId) {
        return { ok: false, error: "Choose one of your players." };
      }
      const [active] = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(and(eq(subscriptions.playerId, input.playerId), isNotNull(subscriptions.paidAt), sql`${subscriptions.expiresAt} > ${now}`))
        .limit(1);
      if (active) return { ok: false, error: "This player already has a listing." };
      let credit: {
        id: string;
        status: string;
        expiresAt: Date | null;
        assignedEmail: string | null;
        giftCode: string | null;
        referredCoachId: string;
      } | null = null;
      if (giftCode) {
        const [row] = await tx
          .select({
            id: referralCredits.id,
            status: referralCredits.status,
            expiresAt: referralCredits.expiresAt,
            assignedEmail: referralCredits.assignedEmail,
            giftCode: referralCredits.giftCode,
            referredCoachId: referralCredits.referredCoachId,
          })
          .from(referralCredits)
          .where(eq(referralCredits.giftCode, giftCode))
          .limit(1);
        credit = row ?? null;
      } else if (input.creditId) {
        const [row] = await tx
          .select({
            id: referralCredits.id,
            status: referralCredits.status,
            expiresAt: referralCredits.expiresAt,
            assignedEmail: referralCredits.assignedEmail,
            giftCode: referralCredits.giftCode,
            referredCoachId: referralCredits.referredCoachId,
          })
          .from(referralCredits)
          .where(eq(referralCredits.id, input.creditId))
          .limit(1);
        credit = row ?? null;
      } else if (email) {
        const [row] = await tx
          .select({
            id: referralCredits.id,
            status: referralCredits.status,
            expiresAt: referralCredits.expiresAt,
            assignedEmail: referralCredits.assignedEmail,
            giftCode: referralCredits.giftCode,
            referredCoachId: referralCredits.referredCoachId,
          })
          .from(referralCredits)
          .where(and(eq(referralCredits.assignedEmail, email), eq(referralCredits.status, "assigned")))
          .orderBy(asc(referralCredits.assignedAt))
          .limit(1);
        credit = row ?? null;
      }
      if (!credit) return { ok: false, error: "That credit is not available." };
      const matched = Boolean(
        (giftCode && credit.giftCode === giftCode) || (email && credit.assignedEmail && email === credit.assignedEmail),
      );
      const decision = decideRedeem({
        status: credit.status as CreditStatus,
        expiresAt: credit.expiresAt,
        now,
        plan: "season",
        paidPlansLive: true,
        matched,
      });
      if (!decision.ok) return { ok: false, error: "That credit cannot be used for this listing." };
      const season = currentSeason(now);
      const [updated] = await tx
        .update(referralCredits)
        .set({
          status: "redeemed",
          redeemedAt: now,
          redeemedParentId: input.parentId,
          redeemedPlayerId: input.playerId,
        })
        .where(and(eq(referralCredits.id, credit.id), eq(referralCredits.status, "assigned")))
        .returning({ id: referralCredits.id });
      if (!updated) return { ok: false, error: "That credit is not available." };
      await tx.insert(subscriptions).values({
        parentId: input.parentId,
        playerId: input.playerId,
        plan: "season",
        seasonCode: season.seasonCode,
        year: season.year,
        amountCents: 0,
        promoFreeSeason: false,
        stripeSessionId: `referral:${credit.id}`,
        paidAt: now,
        expiresAt: season.expiresAt,
      });
      await tx
        .update(players)
        .set({ season: season.seasonCode, updatedAt: now })
        .where(eq(players.id, input.playerId));
      await writeReferralAudit(tx, {
        type: "credit_redeemed",
        at: now,
        actorType: "system",
        actorId: input.parentId,
        referredCoachId: credit.referredCoachId,
        creditId: credit.id,
        detail: { plan: "season" },
      });
      return { ok: true as const };
    });
  } catch (error) {
    console.error("Could not redeem a referral credit", error instanceof Error ? error.name : "");
    return { ok: false, error: "That credit could not be applied." };
  }
}

/** Called after a paid season checkout that carried this credit. Does not create a second listing. */
export async function markCreditRedeemedFromCheckout(input: {
  creditId: string;
  parentId: string;
  playerId: string;
  now?: Date;
}): Promise<void> {
  const db = getDb();
  if (!db) return;
  const now = input.now ?? new Date();
  try {
    await db.transaction(async (tx) => {
      const [credit] = await tx
        .select({
          id: referralCredits.id,
          status: referralCredits.status,
          expiresAt: referralCredits.expiresAt,
          referredCoachId: referralCredits.referredCoachId,
        })
        .from(referralCredits)
        .where(eq(referralCredits.id, input.creditId))
        .limit(1);
      if (!credit) return;
      const decision = decideRedeem({
        status: credit.status as CreditStatus,
        expiresAt: credit.expiresAt,
        now,
        plan: "season",
        paidPlansLive: paidPlansLive(now),
        matched: true,
      });
      if (!decision.ok) return;
      const [updated] = await tx
        .update(referralCredits)
        .set({
          status: "redeemed",
          redeemedAt: now,
          redeemedParentId: input.parentId,
          redeemedPlayerId: input.playerId,
        })
        .where(and(eq(referralCredits.id, credit.id), eq(referralCredits.status, "assigned")))
        .returning({ id: referralCredits.id });
      if (!updated) return;
      await writeReferralAudit(tx, {
        type: "credit_redeemed",
        at: now,
        actorType: "system",
        actorId: input.parentId,
        referredCoachId: credit.referredCoachId,
        creditId: credit.id,
        detail: { plan: "season", via: "checkout" },
      });
    });
  } catch (error) {
    console.error("Could not mark a referral credit redeemed", error instanceof Error ? error.name : "");
  }
}

export async function adminRevokeCredit(
  adminId: string,
  creditId: string,
  reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = new Date();
  const decision = decideRevoke({ status: "banked", cause: "admin", reason });
  if (!decision.ok && decision.reason === "reason") return { ok: false, error: "Write a short reason." };
  try {
    return await db.transaction(async (tx) => {
      const [credit] = await tx
        .select({
          id: referralCredits.id,
          status: referralCredits.status,
          ownerCoachId: referralCredits.ownerCoachId,
          referredCoachId: referralCredits.referredCoachId,
          kind: referralCredits.kind,
        })
        .from(referralCredits)
        .where(eq(referralCredits.id, creditId))
        .limit(1);
      if (!credit) return { ok: false, error: "That credit was not found." };
      const check = decideRevoke({ status: credit.status as CreditStatus, cause: "admin", reason });
      if (!check.ok) return { ok: false, error: "That credit can no longer be revoked." };
      const wasBanked = credit.status === "banked";
      await tx
        .update(referralCredits)
        .set({ status: "revoked", revokedAt: now, revokedBy: adminId, revokeReason: reason.trim() })
        .where(eq(referralCredits.id, credit.id));
      await writeReferralAudit(tx, {
        type: "credit_revoked",
        at: now,
        actorType: "admin",
        actorId: adminId,
        referredCoachId: credit.referredCoachId,
        creditId: credit.id,
        detail: { reason: reason.trim(), kind: credit.kind, cause: "admin" },
      });
      if (wasBanked) await promoteIfRoom(tx, credit.ownerCoachId, now);
      return { ok: true as const };
    });
  } catch (error) {
    console.error("Could not revoke a referral credit", error instanceof Error ? error.name : "");
    return { ok: false, error: "That credit could not be revoked." };
  }
}

export async function adminMatchReferral(input: {
  adminId: string;
  referredCoachId: string;
  inviteCode: string;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const code = input.inviteCode.trim().toLowerCase().replace(/^coach-/, "");
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      const [referred] = await tx
        .select({
          id: coaches.userId,
          email: users.email,
          referrer: coaches.referredByCoachId,
        })
        .from(coaches)
        .innerJoin(users, eq(users.id, coaches.userId))
        .where(eq(coaches.userId, input.referredCoachId))
        .limit(1);
      if (!referred) return { ok: false, error: "That coach was not found." };
      const referrer = await referrerByCode(tx, code);
      const decision = decideManualAttribution({
        alreadyAttributed: Boolean(referred.referrer),
        referrer,
        applicantUserId: referred.id,
        applicantEmail: referred.email,
        reason: input.reason,
      });
      if (!decision.ok) {
        const message =
          decision.reason === "already_attributed"
            ? "This coach already has an attribution. It cannot be changed."
            : decision.reason === "self"
              ? "A coach cannot be attributed to their own account."
              : decision.reason === "referrer_inactive"
                ? "That invite link is not active."
                : decision.reason === "reason"
                  ? "Write a short reason."
                  : "That invite code was not found.";
        return { ok: false, error: message };
      }
      const [updated] = await tx
        .update(coaches)
        .set({
          referredByCoachId: decision.referrerId,
          referralSource: "manual",
          referralAttributedAt: now,
          referralLandedAt: null,
        })
        .where(and(eq(coaches.userId, referred.id), isNull(coaches.referredByCoachId)))
        .returning({ id: coaches.userId });
      if (!updated) return { ok: false, error: "This coach already has an attribution. It cannot be changed." };
      await writeReferralAudit(tx, {
        type: "attribution_set",
        at: now,
        actorType: "admin",
        actorId: input.adminId,
        referrerCoachId: decision.referrerId,
        referredCoachId: referred.id,
        detail: { source: "manual", reason: input.reason.trim() },
      });
      return { ok: true as const };
    });
  } catch (error) {
    console.error("Could not match a referral", error instanceof Error ? error.name : "");
    return { ok: false, error: "That match could not be saved." };
  }
}

export type ApprovalNote = { line: string; flags: string[] };

export async function approvalReferralNotes(coachIds: string[]): Promise<Map<string, ApprovalNote>> {
  const notes = new Map<string, ApprovalNote>();
  const db = getDb();
  if (!db || coachIds.length === 0) return notes;
  const rows = await db
    .select({
      referredId: coaches.userId,
      referredEmail: users.email,
      referredName: coaches.fullName,
      referredOrg: coaches.organization,
      referrerId: referrerCoach.userId,
      referrerName: referrerCoach.fullName,
      referrerOrg: referrerCoach.organization,
      referrerEmail: referrerUser.email,
      inviteCode: referrerCoach.inviteCode,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .innerJoin(referrerCoach, eq(referrerCoach.userId, coaches.referredByCoachId))
    .innerJoin(referrerUser, eq(referrerUser.id, referrerCoach.userId))
    .where(inArray(coaches.userId, coachIds));
  for (const row of rows) {
    const flags = reviewFlagLabels(
      referralReviewFlags({
        referrerEmail: row.referrerEmail,
        referredEmail: row.referredEmail,
        referrerOrg: row.referrerOrg,
        referredOrg: row.referredOrg,
        referrerName: row.referrerName,
        referredName: row.referredName,
      }),
    );
    const code = row.inviteCode ?? row.referrerId;
    notes.set(row.referredId, {
      line: `Invited by Coach ${code} (${row.referrerName})`,
      flags,
    });
  }
  return notes;
}

export type ReferralAdminSnapshot = {
  spotsRemaining: number;
  capFilledAt: string | null;
  invitesIssued: number;
  copyLinkClicks: number;
  copyMessageClicks: number;
  referredRequests: number;
  approvedReferred: number;
  firstNeeds: number;
  holdsCleared: number;
  credits: { status: string; total: number }[];
  invites: { coachId: string; name: string; code: string; issuedAt: string; status: string }[];
  attributions: {
    referredId: string;
    referredName: string;
    referrerId: string;
    referrerName: string;
    source: string;
    at: string;
    flags: string[];
  }[];
  events: { id: string; type: string; at: string; actorType: string; detail: string }[];
  creditRows: {
    id: string;
    ownerName: string;
    kind: string;
    status: string;
    referredName: string;
    assignedEmail: string | null;
    expiresAt: string | null;
  }[];
  shareNote: string;
};

export async function loadReferralAdmin(): Promise<ReferralAdminSnapshot | null> {
  const db = getDb();
  if (!db) return null;
  const [inviteRows, attributionRows, eventRows, creditRows, foundingRows, clickRows] = await Promise.all([
    db
      .select({
        coachId: coaches.userId,
        name: coaches.fullName,
        code: coaches.inviteCode,
        issuedAt: coaches.inviteIssuedAt,
        status: coaches.status,
      })
      .from(coaches)
      .where(isNotNull(coaches.inviteCode))
      .orderBy(desc(coaches.inviteIssuedAt)),
    db
      .select({
        referredId: coaches.userId,
        referredName: coaches.fullName,
        referredEmail: users.email,
        referredOrg: coaches.organization,
        referredStatus: coaches.status,
        source: coaches.referralSource,
        at: coaches.referralAttributedAt,
        referrerId: referrerCoach.userId,
        referrerName: referrerCoach.fullName,
        referrerOrg: referrerCoach.organization,
        referrerEmail: referrerUser.email,
      })
      .from(coaches)
      .innerJoin(users, eq(users.id, coaches.userId))
      .innerJoin(referrerCoach, eq(referrerCoach.userId, coaches.referredByCoachId))
      .innerJoin(referrerUser, eq(referrerUser.id, referrerCoach.userId))
      .where(isNotNull(coaches.referredByCoachId))
      .orderBy(desc(coaches.referralAttributedAt)),
    db
      .select({
        id: referralEvents.id,
        type: referralEvents.eventType,
        at: referralEvents.createdAt,
        actorType: referralEvents.actorType,
        detail: referralEvents.detail,
      })
      .from(referralEvents)
      .orderBy(desc(referralEvents.createdAt))
      .limit(200),
    db
      .select({
        id: referralCredits.id,
        kind: referralCredits.kind,
        status: referralCredits.status,
        assignedEmail: referralCredits.assignedEmail,
        expiresAt: referralCredits.expiresAt,
        ownerName: coaches.fullName,
        referredName: referredCoachRow.fullName,
      })
      .from(referralCredits)
      .innerJoin(coaches, eq(coaches.userId, referralCredits.ownerCoachId))
      .innerJoin(referredCoachRow, eq(referredCoachRow.userId, referralCredits.referredCoachId))
      .orderBy(desc(referralCredits.createdAt)),
    db
      .select({ approvedAt: coaches.approvedAt, founding: coaches.foundingCoach })
      .from(coaches)
      .where(eq(coaches.foundingCoach, true)),
    db
      .select({ type: referralEvents.eventType, total: sql<number>`count(*)::int` })
      .from(referralEvents)
      .where(inArray(referralEvents.eventType, ["copy_link", "copy_message", "first_need_posted", "hold_cleared"]))
      .groupBy(referralEvents.eventType),
  ]);
  const click = (type: string) => Number(clickRows.find((row) => row.type === type)?.total ?? 0);
  const statusCounts = new Map<string, number>();
  for (const credit of creditRows) statusCounts.set(credit.status, (statusCounts.get(credit.status) ?? 0) + 1);
  const filled = capFilledAt(foundingRows.map((row) => row.approvedAt).filter((value): value is Date => value instanceof Date));
  const format = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "America/Indiana/Indianapolis",
        }).format(value)
      : "—";
  return {
    spotsRemaining: foundingSpotsRemaining(foundingRows.length),
    capFilledAt: filled ? format(filled) : null,
    invitesIssued: inviteRows.length,
    copyLinkClicks: click("copy_link"),
    copyMessageClicks: click("copy_message"),
    referredRequests: attributionRows.length,
    approvedReferred: attributionRows.filter((row) => row.referredStatus === "approved").length,
    firstNeeds: click("first_need_posted"),
    holdsCleared: click("hold_cleared"),
    credits: [...statusCounts.entries()].map(([status, total]) => ({ status, total })),
    invites: inviteRows.map((row) => ({
      coachId: row.coachId,
      name: row.name,
      code: row.code ?? "",
      issuedAt: format(row.issuedAt),
      status: row.status,
    })),
    attributions: attributionRows.map((row) => ({
      referredId: row.referredId,
      referredName: row.referredName,
      referrerId: row.referrerId,
      referrerName: row.referrerName,
      source: row.source ?? "",
      at: format(row.at),
      flags: reviewFlagLabels(
        referralReviewFlags({
          referrerEmail: row.referrerEmail,
          referredEmail: row.referredEmail,
          referrerOrg: row.referrerOrg,
          referredOrg: row.referredOrg,
          referrerName: row.referrerName,
          referredName: row.referredName,
        }),
      ),
    })),
    events: eventRows.map((row) => ({
      id: row.id,
      type: row.type,
      at: format(row.at),
      actorType: row.actorType,
      detail: JSON.stringify(row.detail ?? {}),
    })),
    creditRows: creditRows.map((row) => ({
      id: row.id,
      ownerName: row.ownerName,
      kind: row.kind,
      status: row.status,
      referredName: row.referredName,
      assignedEmail: row.assignedEmail,
      expiresAt: format(row.expiresAt),
    })),
    shareNote: SHARE_MEASUREMENT_NOTE,
  };
}

export async function loadGiftCredit(code: string): Promise<{ status: string } | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ status: referralCredits.status })
    .from(referralCredits)
    .where(eq(referralCredits.giftCode, code.trim().toLowerCase()))
    .limit(1);
  return row ?? null;
}

export async function parentCreditsForEmail(email: string): Promise<{ id: string; giftCode: string | null }[]> {
  const db = getDb();
  const normalized = normalizeEmail(email);
  if (!db || !normalized) return [];
  return db
    .select({ id: referralCredits.id, giftCode: referralCredits.giftCode })
    .from(referralCredits)
    .where(and(eq(referralCredits.assignedEmail, normalized), eq(referralCredits.status, "assigned")));
}
