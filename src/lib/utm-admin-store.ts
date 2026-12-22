import { coaches, players } from "@/db/schema";
import { getDb } from "@/db";
import {
  attributionCsv,
  attributionSummary,
  coachRecordIsTest,
  filterAttributionRows,
  type AttributionFilters,
  type AttributionRecord,
} from "@/lib/attribution-admin";

export async function loadAttributionRecords(): Promise<AttributionRecord[] | null> {
  const db = getDb();
  if (!db) return null;
  const [playerRows, coachRows] = await Promise.all([
    db
      .select({
        createdAt: players.createdAt,
        utmSource: players.utmSource,
        utmMedium: players.utmMedium,
        utmCampaign: players.utmCampaign,
        utmContent: players.utmContent,
        utmTerm: players.utmTerm,
        landingPage: players.landingPage,
        firstTouchAt: players.firstTouchAt,
        ageGroup: players.ageGroup,
        state: players.state,
        county: players.county,
        adminTest: players.adminTest,
        deletedAt: players.deletedAt,
      })
      .from(players),
    db
      .select({
        createdAt: coaches.createdAt,
        utmSource: coaches.utmSource,
        utmMedium: coaches.utmMedium,
        utmCampaign: coaches.utmCampaign,
        utmContent: coaches.utmContent,
        utmTerm: coaches.utmTerm,
        landingPage: coaches.landingPage,
        firstTouchAt: coaches.firstTouchAt,
        state: coaches.state,
        county: coaches.county,
        fullName: coaches.fullName,
        teamName: coaches.teamName,
      })
      .from(coaches),
  ]);
  const records: AttributionRecord[] = [
    ...playerRows.map((row) => ({
      kind: "player" as const,
      createdAt: row.createdAt,
      utmSource: row.utmSource,
      utmMedium: row.utmMedium,
      utmCampaign: row.utmCampaign,
      utmContent: row.utmContent,
      utmTerm: row.utmTerm,
      landingPage: row.landingPage,
      firstTouchAt: row.firstTouchAt,
      ageGroup: row.ageGroup,
      state: row.state,
      county: row.county,
      adminTest: row.adminTest,
      deleted: Boolean(row.deletedAt),
      testName: false,
    })),
    ...coachRows.map((row) => ({
      kind: "coach" as const,
      createdAt: row.createdAt,
      utmSource: row.utmSource,
      utmMedium: row.utmMedium,
      utmCampaign: row.utmCampaign,
      utmContent: row.utmContent,
      utmTerm: row.utmTerm,
      landingPage: row.landingPage,
      firstTouchAt: row.firstTouchAt,
      ageGroup: null,
      state: row.state,
      county: row.county,
      adminTest: false,
      deleted: false,
      testName: coachRecordIsTest(row.fullName, row.teamName),
    })),
  ];
  records.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return records;
}

export async function loadAttributionAdmin(filters: AttributionFilters) {
  const records = await loadAttributionRecords();
  if (!records) return null;
  const filtered = filterAttributionRows(records, filters);
  return {
    summary: attributionSummary(records),
    filteredSummary: attributionSummary(filtered),
    rows: filtered,
    csv: attributionCsv(filtered),
  };
}
