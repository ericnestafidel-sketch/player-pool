import { randomUUID } from "node:crypto";
import { currentUser } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { coachReferences, coaches, parents, users } from "@/db/schema";
import { normalizeAccountEmail, planAccountEmailClaim } from "@/lib/account-email";
import { deliverCoachApplicationReceived, deliverCoachDeclined, deliverCoachInfoRequest } from "@/lib/alerts-mail";
import { LEGAL_VERSION } from "@/lib/legal";
import { getDb } from "@/db";
import { coachProfileAgeOptions, ORGANIZATIONS } from "@/lib/coach-options";
import { selectedAges } from "@/lib/coach-profile";
import { parseSlimCoachApplication } from "@/lib/coach-application";
import { canonicalCounty } from "@/lib/counties";
import { PICKUP_INVITE_COOKIE, isPickupInvite } from "@/lib/cooperstown-pickup";
import { planAdminClaim } from "@/lib/admin-record";
import { playerSignupStatus, SIGNUP_FULL_MESSAGE } from "@/lib/signup-access";
import { FOUNDING_COACH_LIMIT } from "@/lib/founding";
import { assignNextFoundingNumber } from "@/lib/founding-assign";
import { sendCoachWelcomeOnce } from "@/lib/coach-welcome";
import { notifyParentsOfCoachNeeds } from "@/lib/parent-need-alert";
import { ALREADY_ON_PLAYER_POOL, COACH_INVITE_COOKIE, parseInviteCookie } from "@/lib/referral-rules";
import { afterCoachStatusChange, planLinkAttribution, writeReferralAudit } from "@/lib/referral";
import { sendPendingCoachAlert } from "@/lib/notify";
import { adminAccess, mergePublicMetadata, type Viewer } from "@/lib/viewer";
import { normalizeSignupSource, SIGNUP_SOURCE_COOKIE } from "@/lib/signup-source";
import { persistCoachAffiliate, settleCoachNeedPayouts } from "@/lib/affiliate-store";
import { fallbackUtmTouch, persistCoachUtm } from "@/lib/utm-store";
import { attachDraftsToUser, completeSignupDraft } from "@/lib/draft-store";
import { isTestProfileName } from "@/lib/funnel";
import { recordFunnelEvent } from "@/lib/funnel-store";

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function pickupCoachFromRequest(formData: FormData): Promise<boolean> {
  if (isPickupInvite(formData.get("pickup"))) return true;
  try {
    const store = await cookies();
    return isPickupInvite(store.get(PICKUP_INVITE_COOKIE)?.value);
  } catch {
    return false;
  }
}

/** Allowlisted ?ref= source saved in a first-party cookie before sign-up. */
async function readSignupSourceCookie(): Promise<string | null> {
  try {
    const store = await cookies();
    return normalizeSignupSource(store.get(SIGNUP_SOURCE_COOKIE)?.value);
  } catch {
    return null;
  }
}

export async function claimParent(viewer: Viewer): Promise<{ ok: true } | { ok: false; error: string }> {
  if (viewer.role === "parent") return { ok: true };
  const signupStatus = await playerSignupStatus();
  if (signupStatus === "full") return { ok: false, error: SIGNUP_FULL_MESSAGE };
  if (signupStatus !== "open") return { ok: false, error: "Player sign-up is coming soon." };
  if (viewer.role) return { ok: false, error: "This account already has a role." };
  if (viewer.signupIntent === "coach") {
    return { ok: false, error: "This account was started as a coach." };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const clerkUser = await currentUser();
  if (!clerkUser) return { ok: false, error: "Sign in again to continue." };
  const rawEmail = clerkUser.primaryEmailAddress?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;
  if (!rawEmail) return { ok: false, error: "An email address is required." };
  const email = normalizeAccountEmail(rawEmail);
  const displayName =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim() || "Parent";
  const phone = clerkUser.primaryPhoneNumber?.phoneNumber ?? null;
  const signupSource = await readSignupSourceCookie();
  const [byId] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, viewer.userId))
    .limit(1);
  const byEmail = await userByEmail(db as AdminTx, email);
  const claim = planAccountEmailClaim({
    userId: viewer.userId,
    intendedRole: "parent",
    byIdRole: byId?.role ?? null,
    emailOwnerId: byEmail?.id ?? null,
    emailOwnerRole: byEmail?.role ?? null,
  });
  if (claim === "blocked") {
    return { ok: false, error: "This email is already on a Player Pool account. Sign in with that account." };
  }
  if (claim === "relink" && byEmail) {
    try {
      await db.transaction(async (tx) => {
        await relinkUserAccount(tx, {
          oldId: byEmail.id,
          newId: viewer.userId,
          role: "parent",
          email,
          phone: phone ?? byEmail.phone,
          hasNewRow: false,
        });
      });
    } catch (error) {
      console.error("Could not relink the parent account", error instanceof Error ? error.name : "");
      return { ok: false, error: "Could not connect this login to the existing parent account." };
    }
  } else if (claim === "ready") {
    try {
      await db.update(users).set({ email }).where(eq(users.id, viewer.userId));
    } catch (error) {
      console.error("Could not normalize the parent email", error instanceof Error ? error.name : "");
    }
  } else {
    try {
      await db.transaction(async (tx) => {
        await tx.insert(users).values({
          id: viewer.userId,
          role: "parent",
          email,
          phone,
        });
        await tx.insert(parents).values({
          userId: viewer.userId,
          displayName,
          signupSource,
        });
      });
    } catch {
      const [existing] = await db
        .select({ role: users.role })
        .from(users)
        .where(eq(users.id, viewer.userId))
        .limit(1);
      if (existing?.role !== "parent") {
        return { ok: false, error: "Could not create the parent account." };
      }
    }
  }
  try {
    await mergePublicMetadata(viewer.userId, { role: "parent", signupIntent: "parent" });
  } catch (error) {
    console.error("Could not sync parent role to Clerk", error instanceof Error ? error.name : "");
  }
  await attachDraftsToUser(viewer.userId, email, "parent");
  await recordFunnelEvent({ audience: "parent", event: "account_created", userId: viewer.userId });
  return { ok: true };
}

/** A parents row for an admin test account. Does not change users.role or Clerk metadata. */
export async function ensureParentProfile(
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [account] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!account) {
    const created = await ensureAdminRecord(userId);
    if (created !== "ready") return { ok: false, error: "Database is not configured yet." };
  } else if (account.role !== "admin") {
    return { ok: false, error: "This account already has a role." };
  }
  const [existing] = await db
    .select({ userId: parents.userId })
    .from(parents)
    .where(eq(parents.userId, userId))
    .limit(1);
  if (existing) return { ok: true };
  const clerkUser = await currentUser();
  const displayName =
    [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(" ").trim() || "Admin";
  await db.insert(parents).values({ userId, displayName }).onConflictDoNothing();
  return { ok: true };
}

export async function ensureAdminRecord(
  userId: string,
): Promise<"ready" | "no-db" | "denied"> {
  const access = await adminAccess(userId);
  const db = getDb();
  if (!access.allowed) {
    if (!db) return "denied";
    const [existing] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return existing?.role === "admin" ? "ready" : "denied";
  }
  if (!db) return "no-db";
  const clerkUser = await currentUser();
  const email =
    access.verifiedEmail ??
    clerkUser?.primaryEmailAddress?.emailAddress ??
    clerkUser?.emailAddresses[0]?.emailAddress ??
    `${userId}@users.playerpool.local`;
  try {
    await db.transaction(async (tx) => {
      await claimAdminUser(tx, userId, email);
    });
  } catch (error) {
    console.error("Could not save admin record", error instanceof Error ? error.name : "");
    return "denied";
  }
  if (!access.metadataAdmin) {
    try {
      await mergePublicMetadata(userId, { role: "admin" });
    } catch (error) {
      console.error("Could not sync admin role to Clerk", error instanceof Error ? error.name : "");
    }
  }
  return "ready";
}

type AdminTx = Parameters<NonNullable<ReturnType<typeof getDb>>["transaction"]>[0] extends (
  tx: infer T,
) => Promise<unknown>
  ? T
  : never;

async function userByEmail(
  db: AdminTx,
  email: string,
): Promise<{ id: string; role: "parent" | "coach" | "admin"; phone: string | null } | null> {
  const [row] = await db
    .select({ id: users.id, role: users.role, phone: users.phone })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizeAccountEmail(email)}`)
    .limit(1);
  return row ?? null;
}

/** Move a dev-instance user (same email, old Clerk id) onto the signed-in id. */
async function claimAdminUser(tx: AdminTx, userId: string, rawEmail: string) {
  const email = normalizeAccountEmail(rawEmail);
  const [byId] = await tx
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const byEmail = await userByEmail(tx, email);
  const plan = planAdminClaim({
    userId,
    byIdRole: byId?.role ?? null,
    emailOwnerId: byEmail?.id ?? null,
  });
  if (plan === "ready") return;
  if (plan === "promote") {
    await tx.update(users).set({ role: "admin", email }).where(eq(users.id, userId));
    return;
  }
  if (plan === "insert") {
    await tx.insert(users).values({ id: userId, role: "admin", email });
    return;
  }
  const oldId = byEmail?.id;
  if (!oldId || oldId === userId) return;
  await relinkUserAccount(tx, {
    oldId,
    newId: userId,
    role: "admin",
    email,
    phone: byEmail?.phone ?? null,
    hasNewRow: Boolean(byId),
  });
}

/**
 * Point an existing account (same email, old Clerk id) at the signed-in id.
 * Player profiles, coach applications, and Needs move with it. Email is stored lowercase.
 */
async function relinkUserAccount(
  tx: AdminTx,
  input: {
    oldId: string;
    newId: string;
    role: "parent" | "coach" | "admin";
    email: string;
    phone: string | null;
    hasNewRow: boolean;
  },
) {
  const { oldId, newId } = input;
  await tx
    .update(users)
    .set({ email: `${oldId}@replaced.playerpool.invalid` })
    .where(eq(users.id, oldId));
  if (input.hasNewRow) {
    await tx.update(users).set({ role: input.role, email: input.email }).where(eq(users.id, newId));
  } else {
    await tx.insert(users).values({
      id: newId,
      role: input.role,
      email: input.email,
      phone: input.phone,
    });
  }
  const [existingParent] = await tx
    .select({ alertToken: parents.alertToken })
    .from(parents)
    .where(eq(parents.userId, oldId))
    .limit(1);
  if (existingParent) {
    // Free the unique unsubscribe token before the new row takes it.
    await tx.update(parents).set({ alertToken: randomUUID() }).where(eq(parents.userId, oldId));
  }
  const alertTokenSql = existingParent ? sql`${existingParent.alertToken}::uuid` : sql`alert_token`;
  await tx.execute(sql`
    insert into parents (
      user_id, display_name, terms_accepted_at, terms_version, signup_source, heard_about,
      welcome_emailed_at, retention_notice_sent_at, need_alerts, alert_token
    )
    select
      ${newId}, display_name, terms_accepted_at, terms_version, signup_source, heard_about,
      welcome_emailed_at, retention_notice_sent_at, need_alerts, ${alertTokenSql}
    from parents where user_id = ${oldId}
    on conflict (user_id) do nothing
  `);
  await tx.execute(sql`update players set parent_id = ${newId} where parent_id = ${oldId}`);
  await tx.execute(sql`update subscriptions set parent_id = ${newId} where parent_id = ${oldId}`);
  await tx.execute(sql`update blocks set parent_id = ${newId} where parent_id = ${oldId}`);
  await tx.execute(sql`update reports set reporter_parent_id = ${newId} where reporter_parent_id = ${oldId}`);
  await tx.execute(sql`update need_alerts set parent_id = ${newId} where parent_id = ${oldId}`);
  await tx.execute(sql`update need_applications set parent_id = ${newId} where parent_id = ${oldId}`);
  await tx.execute(sql`update referral_credits set redeemed_parent_id = ${newId} where redeemed_parent_id = ${oldId}`);
  await tx.execute(sql`delete from parents where user_id = ${oldId}`);
  const [existingCoach] = await tx.select().from(coaches).where(eq(coaches.userId, oldId)).limit(1);
  if (existingCoach) {
    // Free the unique founding number, invite code, and alert token before the new row takes them.
    await tx
      .update(coaches)
      .set({ foundingNumber: null, inviteCode: null, alertToken: randomUUID() })
      .where(eq(coaches.userId, oldId));
    await tx.insert(coaches).values({ ...existingCoach, userId: newId }).onConflictDoNothing();
  }
  await tx.execute(sql`update coach_references set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update profile_views set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update contact_requests set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update blocks set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update reports set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update coach_notes set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update saved_searches set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update coach_search_alerts set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update coach_search_alert_sends set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update coach_empty_searches set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update board_posts set coach_id = ${newId} where coach_id = ${oldId}`);
  await tx.execute(sql`update referral_holds set referred_coach_id = ${newId} where referred_coach_id = ${oldId}`);
  await tx.execute(sql`update referral_credits set owner_coach_id = ${newId} where owner_coach_id = ${oldId}`);
  await tx.execute(sql`update referral_credits set referred_coach_id = ${newId} where referred_coach_id = ${oldId}`);
  await tx.execute(sql`update coaches set referred_by_coach_id = ${newId} where referred_by_coach_id = ${oldId}`);
  await tx.execute(sql`update coaches set approved_by = ${newId} where approved_by = ${oldId}`);
  await tx.execute(sql`update thread_reports set reporter_id = ${newId} where reporter_id = ${oldId}`);
  await tx.execute(sql`update board_reports set reporter_id = ${newId} where reporter_id = ${oldId}`);
  await tx.execute(sql`delete from coaches where user_id = ${oldId}`);
  await tx.execute(sql`delete from users where id = ${oldId}`);
}

export type FieldErrors = Record<string, string>;

export async function submitCoachApplication(
  viewer: Viewer,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error?: string; fieldErrors: FieldErrors }> {
  if (viewer.role === "coach") return { ok: true };
  if (viewer.signupIntent === "parent") {
    return {
      ok: false,
      error: "This account was started as a parent. Coach access needs its own login.",
      fieldErrors: {},
    };
  }
  if (viewer.role) {
    return {
      ok: false,
      error: "Parent accounts cannot request coach access. Coaches need their own login.",
      fieldErrors: {},
    };
  }
  const db = getDb();
  if (!db) {
    return { ok: false, error: "Database is not configured yet.", fieldErrors: {} };
  }
  const clerkUser = await currentUser();
  const rawEmail =
    clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress;
  if (!rawEmail) {
    return { ok: false, error: "Your account needs an email address.", fieldErrors: {} };
  }
  const email = normalizeAccountEmail(rawEmail);
  const [byId] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, viewer.userId))
    .limit(1);
  const byEmail = await userByEmail(db as AdminTx, email);
  const accountClaim = planAccountEmailClaim({
    userId: viewer.userId,
    intendedRole: "coach",
    byIdRole: byId?.role ?? null,
    emailOwnerId: byEmail?.id ?? null,
    emailOwnerRole: byEmail?.role ?? null,
  });
  if (accountClaim === "blocked") {
    return { ok: false, error: ALREADY_ON_PLAYER_POOL, fieldErrors: {} };
  }
  if (accountClaim === "relink" && byEmail) {
    try {
      await db.transaction(async (tx) => {
        await relinkUserAccount(tx, {
          oldId: byEmail.id,
          newId: viewer.userId,
          role: "coach",
          email,
          phone: byEmail.phone,
          hasNewRow: false,
        });
      });
    } catch (error) {
      console.error("Could not relink the coach account", error instanceof Error ? error.name : "");
      return { ok: false, error: "Could not connect this login to the existing coach account.", fieldErrors: {} };
    }
  }
  if (accountClaim === "ready" || accountClaim === "relink") {
    const [existingCoach] = await db
      .select({ createdAt: coaches.createdAt })
      .from(coaches)
      .where(eq(coaches.userId, viewer.userId))
      .limit(1);
    if (existingCoach) return { ok: true };
  }

  const pickupCoach = await pickupCoachFromRequest(formData);
  const parsed = parseSlimCoachApplication(formData, email, { pickupCoach });
  if (Object.keys(parsed.fieldErrors).length) return { ok: false, fieldErrors: parsed.fieldErrors };
  const {
    values,
    phone,
    organization,
    yearsExperience,
    useNote,
    proofKind,
    verifyUrl,
    proofPlatform,
    proofTeamId,
    verifyByEmail,
    callRequested,
    reference,
  } = parsed;

  const now = new Date();
  let inviteCookie = null;
  try {
    const store = await cookies();
    inviteCookie = parseInviteCookie(store.get(COACH_INVITE_COOKIE)?.value, now);
  } catch {
    inviteCookie = null;
  }
  try {
    await db.transaction(async (tx) => {
      const attribution = await planLinkAttribution(tx, {
        cookie: inviteCookie,
        applicantUserId: viewer.userId,
        applicantEmail: email,
        now,
        existingCoachCreatedAt: null,
        alreadyAttributed: false,
      });
      if (accountClaim === "insert") {
        await tx.insert(users).values({
          id: viewer.userId,
          role: "coach",
          email,
          phone,
        });
      } else {
        await tx.update(users).set({ role: "coach", email, phone }).where(eq(users.id, viewer.userId));
      }
      await tx.insert(coaches).values({
        userId: viewer.userId,
        fullName: values.fullName,
        teamName: values.teamName,
        organization,
        agesCoached: values.agesCoached,
        yearsExperience,
        state: values.state,
        county: pickupCoach ? (canonicalCounty(values.state, values.county) ?? values.county) : values.county,
        pickupCoach,
        pickupInvite: pickupCoach ? "michael" : null,
        verifyUrl,
        proofKind,
        proofPlatform,
        proofTeamId,
        verifyByEmail,
        callRequested,
        useNote,
        status: "pending",
        conductAgreedAt: now,
        conductVersion: LEGAL_VERSION,
        eligibilityAttestedAt: now,
        safetyRulesAgreedAt: now,
        checklistConduct: true,
        ...(attribution.columns ?? {}),
      });
      if (attribution.audit) await writeReferralAudit(tx, attribution.audit);
      if (reference) {
        await tx.insert(coachReferences).values({
          coachId: viewer.userId,
          name: reference.name,
          role: reference.role,
          teamOrg: reference.teamOrg,
          contact: reference.contact,
        });
      }
    });
  } catch {
    const [existing] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, viewer.userId))
      .limit(1);
    if (existing?.role === "coach") return { ok: true };
    return { ok: false, error: "Could not save the request.", fieldErrors: {} };
  }
  try {
    await mergePublicMetadata(viewer.userId, {
      role: "coach",
      coachStatus: "pending",
      signupIntent: "coach",
    });
  } catch (error) {
    console.error("Could not sync coach role to Clerk", error instanceof Error ? error.name : "");
  }
  try {
    await sendPendingCoachAlert({
      fullName: values.fullName,
      teamName: values.teamName,
      organization: organization || "Not given",
      state: values.state,
    });
  } catch (error) {
    console.error("Could not send pending coach alert", error instanceof Error ? error.name : "");
  }
  await deliverCoachApplicationReceived(email, values.fullName);
  await persistCoachAffiliate(viewer.userId);
  const utmField = formData.get("pp_utm");
  await persistCoachUtm(
    viewer.userId,
    fallbackUtmTouch({ formValue: typeof utmField === "string" ? utmField : null }),
  );
  await attachDraftsToUser(viewer.userId, email, "coach");
  await completeSignupDraft(viewer.userId, "coach");
  await recordFunnelEvent({
    audience: "coach",
    event: "account_created",
    userId: viewer.userId,
    isTest: isTestProfileName(values.fullName) || isTestProfileName(values.teamName),
  });
  return { ok: true };
}

export async function updateCoachTeamCard(
  viewer: Viewer,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error?: string; fieldErrors: FieldErrors }> {
  if (viewer.role !== "coach" || viewer.coachStatus !== "approved") {
    return {
      ok: false,
      error: "Only approved coaches can edit the team card.",
      fieldErrors: {},
    };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet.", fieldErrors: {} };

  const teamName = text(formData.get("teamName"));
  const organization = text(formData.get("organization"));
  const ages = formData
    .getAll("ages")
    .filter((value): value is string => typeof value === "string");
  const yearsRaw = text(formData.get("yearsExperience"));
  const fieldErrors: FieldErrors = {};
  if (teamName.length < 2 || teamName.length > 80) fieldErrors.teamName = "Enter your team name.";
  if (organization && !(ORGANIZATIONS as readonly string[]).includes(organization)) {
    fieldErrors.organization = "Choose an organization, or leave it blank.";
  }
  // 8U-17U, plus an older age (18U) this coach already has saved, so saving other changes keeps it.
  const [current] = await db
    .select({ agesCoached: coaches.agesCoached })
    .from(coaches)
    .where(eq(coaches.userId, viewer.userId))
    .limit(1);
  const allowedAges = coachProfileAgeOptions(selectedAges(current?.agesCoached ?? ""));
  const uniqueAges = allowedAges.filter((age) => ages.includes(age));
  if (uniqueAges.length === 0) fieldErrors.ages = "Select at least one age group.";
  let yearsExperience: number | null = null;
  if (yearsRaw) {
    const years = Number(yearsRaw);
    if (!Number.isInteger(years) || years < 0 || years > 60) {
      fieldErrors.yearsExperience = "Enter years as a whole number, or leave it blank.";
    } else {
      yearsExperience = years;
    }
  }
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

  try {
    await db
      .update(coaches)
      .set({
        teamName,
        organization,
        agesCoached: uniqueAges.join(", "),
        yearsExperience,
      })
      .where(eq(coaches.userId, viewer.userId));
  } catch {
    return { ok: false, error: "Could not save the team card.", fieldErrors: {} };
  }
  return { ok: true };
}

const STATUS_UPDATES = ["approved", "denied", "suspended"] as const;
type ReviewStatus = (typeof STATUS_UPDATES)[number];

export async function setCoachStatus(input: {
  adminId: string;
  coachId: string;
  status: ReviewStatus;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!STATUS_UPDATES.includes(input.status)) {
    return { ok: false, error: "Unknown status." };
  }
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(48201)`);
    const [coach] = await tx
      .select({
        userId: coaches.userId,
        foundingCoach: coaches.foundingCoach,
        foundingNumber: coaches.foundingNumber,
        verifyUrl: coaches.verifyUrl,
        proofPlatform: coaches.proofPlatform,
        proofTeamId: coaches.proofTeamId,
        teamName: coaches.teamName,
        proofKind: coaches.proofKind,
      })
      .from(coaches)
      .where(eq(coaches.userId, input.coachId))
      .limit(1);
    if (!coach) return false;
    if (input.status === "approved") {
      const refs = await tx
        .select({
          name: coachReferences.name,
          role: coachReferences.role,
          contact: coachReferences.contact,
        })
        .from(coachReferences)
        .where(eq(coachReferences.coachId, input.coachId));
      const [account] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, input.coachId))
        .limit(1);
      const { coachHasVerifiableProof } = await import("@/lib/coach-proof");
      if (
        !coachHasVerifiableProof({
          verifyUrl: coach.verifyUrl,
          proofPlatform: coach.proofPlatform,
          proofTeamId: coach.proofTeamId,
          teamName: coach.teamName,
          accountEmail: account?.email ?? "",
          proofKind: coach.proofKind,
          references: refs,
        })
      ) {
        return false;
      }
    }
    let foundingCoach = coach.foundingCoach;
    let foundingNumber = coach.foundingNumber;
    if (input.status === "approved" && !foundingCoach && foundingNumber == null) {
      const nextNumber = await assignNextFoundingNumber(tx);
      if (nextNumber != null) {
        foundingNumber = nextNumber;
        foundingCoach = true;
      }
    }
    await tx
      .update(coaches)
      .set({
        status: input.status,
        statusReason: input.reason || null,
        approvedAt: input.status === "approved" ? now : null,
        approvedBy: input.status === "approved" ? input.adminId : null,
        foundingCoach,
        foundingNumber,
      })
      .where(eq(coaches.userId, input.coachId));
    await afterCoachStatusChange(tx, {
      coachId: input.coachId,
      status: input.status,
      adminId: input.adminId,
      now,
    });
    return true;
  });
  if (!updated) {
    return {
      ok: false,
      error:
        input.status === "approved"
          ? "Approval needs at least one verifiable item: a team or club page that names the coach, a USSSA, Perfect Game, or GameChanger listing, a club-domain email, or a league or club admin reference."
          : "Coach not found.",
    };
  }
  try {
    await mergePublicMetadata(input.coachId, { role: "coach", coachStatus: input.status });
  } catch (error) {
    console.error("Could not sync coach status to Clerk", error instanceof Error ? error.name : "");
  }
  if (input.status === "approved") {
    await sendCoachWelcomeOnce(input.coachId);
    try {
      await notifyParentsOfCoachNeeds(input.coachId);
    } catch (error) {
      console.error("Could not email parents about this coach's Needs", error instanceof Error ? error.name : "");
    }
    await recordFunnelEvent({ audience: "coach", event: "coach_approved", userId: input.coachId });
    await settleCoachNeedPayouts(input.coachId);
  }
  if (input.status === "denied") await deliverCoachDeclined(input.coachId, input.reason);
  return { ok: true };
}

export async function setFoundingCoach(
  coachId: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(48201)`);
    const [coach] = await tx
      .select({
        userId: coaches.userId,
        foundingCoach: coaches.foundingCoach,
        foundingNumber: coaches.foundingNumber,
      })
      .from(coaches)
      .where(eq(coaches.userId, coachId))
      .limit(1);
    if (!coach) return { ok: false, error: "Coach not found." };
    if (!enabled) {
      await tx.update(coaches).set({ foundingCoach: false }).where(eq(coaches.userId, coachId));
      return { ok: true };
    }
    if (coach.foundingCoach) return { ok: true };
    if (coach.foundingNumber != null) {
      await tx.update(coaches).set({ foundingCoach: true }).where(eq(coaches.userId, coachId));
      return { ok: true };
    }
    const nextNumber = await assignNextFoundingNumber(tx);
    if (nextNumber == null) {
      return { ok: false, error: "The " + FOUNDING_COACH_LIMIT + " founding coach spots are filled." };
    }
    await tx
      .update(coaches)
      .set({ foundingCoach: true, foundingNumber: nextNumber })
      .where(eq(coaches.userId, coachId));
    return { ok: true };
  });
}

export async function saveCoachChecklist(input: {
  coachId: string;
  teamPage: boolean;
  org: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  await db
    .update(coaches)
    .set({
      checklistTeamPage: input.teamPage,
      checklistOrg: input.org,
    })
    .where(eq(coaches.userId, input.coachId));
  return { ok: true };
}

export async function saveInfoRequest(input: {
  coachId: string;
  note: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const note = input.note.trim();
  if (note.length < 4) return { ok: false, error: "Write a short note first." };
  const db = getDb();
  if (!db) return { ok: false, error: "Database is not configured yet." };
  const [saved] = await db
    .update(coaches)
    .set({ infoRequestNote: note, infoRequestedAt: new Date() })
    .where(eq(coaches.userId, input.coachId))
    .returning({ userId: coaches.userId });
  if (!saved) return { ok: false, error: "Coach not found." };
  await deliverCoachInfoRequest(input.coachId, note);
  return { ok: true };
}
