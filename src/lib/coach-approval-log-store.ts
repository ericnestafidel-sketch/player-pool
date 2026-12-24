import { eq } from "drizzle-orm";
import { coachApprovalLogs, coaches, users } from "@/db/schema";
import { getDb } from "@/db";
import { backfillApprovalLog, unknownText, type CoachApprovalLog } from "@/lib/coach-approval-log";

function fromRow(row: typeof coachApprovalLogs.$inferSelect): CoachApprovalLog {
  const contacted = row.referenceContacted === "yes" || row.referenceContacted === "no" ? row.referenceContacted : "unknown";
  return {
    coachId: row.coachId,
    coachName: unknownText(row.coachName),
    teamName: unknownText(row.teamName),
    county: unknownText(row.county),
    state: unknownText(row.state),
    email: unknownText(row.email),
    approvedAt: row.approvedAt,
    approvedBy: row.approvedBy,
    checkedFacebook: row.checkedFacebook,
    checkedOnline: row.checkedOnline,
    checkedTeamWebsite: row.checkedTeamWebsite,
    checkedGoogle: row.checkedGoogle,
    sourceLinks: unknownText(row.sourceLinks),
    resultNotes: unknownText(row.resultNotes),
    referenceContacted: contacted,
    referenceReply: unknownText(row.referenceReply),
    recheckDate: row.recheckDate,
  };
}

/** Fill missing logs for approved coaches from data already in the database. */
export async function backfillApprovedCoachLogs(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const approved = await db
    .select({
      coachId: coaches.userId,
      fullName: coaches.fullName,
      teamName: coaches.teamName,
      county: coaches.county,
      state: coaches.state,
      email: users.email,
      approvedAt: coaches.approvedAt,
      approvedBy: coaches.approvedBy,
      verifyUrl: coaches.verifyUrl,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(eq(coaches.status, "approved"));
  for (const coach of approved) {
    const [existing] = await db
      .select({ coachId: coachApprovalLogs.coachId })
      .from(coachApprovalLogs)
      .where(eq(coachApprovalLogs.coachId, coach.coachId))
      .limit(1);
    if (existing) continue;
    const log = backfillApprovalLog(coach);
    await db.insert(coachApprovalLogs).values({
      coachId: log.coachId,
      coachName: log.coachName,
      teamName: log.teamName,
      county: log.county,
      state: log.state,
      email: log.email,
      approvedAt: log.approvedAt,
      approvedBy: log.approvedBy,
      checkedFacebook: log.checkedFacebook,
      checkedOnline: log.checkedOnline,
      checkedTeamWebsite: log.checkedTeamWebsite,
      checkedGoogle: log.checkedGoogle,
      sourceLinks: log.sourceLinks,
      resultNotes: log.resultNotes,
      referenceContacted: log.referenceContacted,
      referenceReply: log.referenceReply,
      recheckDate: log.recheckDate,
    });
  }
}

export async function loadApprovalLogs(): Promise<Map<string, CoachApprovalLog>> {
  const db = getDb();
  const map = new Map<string, CoachApprovalLog>();
  if (!db) return map;
  await backfillApprovedCoachLogs();
  const rows = await db.select().from(coachApprovalLogs);
  for (const row of rows) map.set(row.coachId, fromRow(row));
  return map;
}

export async function saveApprovalLog(
  input: Pick<
    CoachApprovalLog,
    | "coachId"
    | "checkedFacebook"
    | "checkedOnline"
    | "checkedTeamWebsite"
    | "checkedGoogle"
    | "sourceLinks"
    | "resultNotes"
    | "referenceContacted"
    | "referenceReply"
    | "recheckDate"
  >,
): Promise<void> {
  const db = getDb();
  if (!db) return;
  const [coach] = await db
    .select({
      fullName: coaches.fullName,
      teamName: coaches.teamName,
      county: coaches.county,
      state: coaches.state,
      email: users.email,
      approvedAt: coaches.approvedAt,
      approvedBy: coaches.approvedBy,
    })
    .from(coaches)
    .innerJoin(users, eq(users.id, coaches.userId))
    .where(eq(coaches.userId, input.coachId))
    .limit(1);
  if (!coach) return;
  const values = {
    coachId: input.coachId,
    coachName: unknownText(coach.fullName),
    teamName: unknownText(coach.teamName),
    county: unknownText(coach.county),
    state: unknownText(coach.state),
    email: unknownText(coach.email),
    approvedAt: coach.approvedAt,
    approvedBy: coach.approvedBy,
    checkedFacebook: input.checkedFacebook,
    checkedOnline: input.checkedOnline,
    checkedTeamWebsite: input.checkedTeamWebsite,
    checkedGoogle: input.checkedGoogle,
    sourceLinks: unknownText(input.sourceLinks),
    resultNotes: unknownText(input.resultNotes),
    referenceContacted: input.referenceContacted,
    referenceReply: unknownText(input.referenceReply),
    recheckDate: input.recheckDate,
    updatedAt: new Date(),
  };
  await db.insert(coachApprovalLogs).values(values).onConflictDoUpdate({
    target: coachApprovalLogs.coachId,
    set: {
      checkedFacebook: values.checkedFacebook,
      checkedOnline: values.checkedOnline,
      checkedTeamWebsite: values.checkedTeamWebsite,
      checkedGoogle: values.checkedGoogle,
      sourceLinks: values.sourceLinks,
      resultNotes: values.resultNotes,
      referenceContacted: values.referenceContacted,
      referenceReply: values.referenceReply,
      recheckDate: values.recheckDate,
      updatedAt: values.updatedAt,
    },
  });
}
