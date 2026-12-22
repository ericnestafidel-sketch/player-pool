import { isTestProfileName } from "@/lib/funnel";

export type AttributionKind = "player" | "coach";

export type AttributionRecord = {
  kind: AttributionKind;
  createdAt: Date;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  landingPage: string | null;
  firstTouchAt: Date | null;
  ageGroup: string | null;
  state: string | null;
  county: string | null;
  adminTest: boolean;
  deleted: boolean;
  testName: boolean;
};

export type AttributionFilters = {
  kind?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
};

export type AttributionCountRow = {
  key: string;
  players: number;
  coaches: number;
  total: number;
};

const NONE = "(none)";

export function isCountedAttribution(row: AttributionRecord): boolean {
  if (row.kind === "player") return !row.adminTest && !row.deleted;
  return !row.testName;
}

export function coachRecordIsTest(fullName: string, teamName: string): boolean {
  return isTestProfileName(fullName) || isTestProfileName(teamName);
}

function fieldValue(row: AttributionRecord, field: keyof AttributionFilters): string {
  if (field === "kind") return row.kind;
  if (field === "utm_source") return row.utmSource?.trim() || NONE;
  if (field === "utm_medium") return row.utmMedium?.trim() || NONE;
  if (field === "utm_campaign") return row.utmCampaign?.trim() || NONE;
  if (field === "utm_content") return row.utmContent?.trim() || NONE;
  if (field === "utm_term") return row.utmTerm?.trim() || NONE;
  return NONE;
}

export function filterAttributionRows(
  rows: readonly AttributionRecord[],
  filters: AttributionFilters,
): AttributionRecord[] {
  return rows.filter((row) => {
    if (!isCountedAttribution(row)) return false;
    if (filters.kind === "player" || filters.kind === "coach") {
      if (row.kind !== filters.kind) return false;
    }
    for (const field of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const) {
      const wanted = filters[field]?.trim();
      if (!wanted) continue;
      if (fieldValue(row, field) !== wanted) return false;
    }
    return true;
  });
}

function countBy(
  rows: readonly AttributionRecord[],
  field: Exclude<keyof AttributionFilters, "kind">,
): AttributionCountRow[] {
  const map = new Map<string, AttributionCountRow>();
  for (const row of rows) {
    const key = fieldValue(row, field);
    let entry = map.get(key);
    if (!entry) {
      entry = { key, players: 0, coaches: 0, total: 0 };
      map.set(key, entry);
    }
    if (row.kind === "player") entry.players += 1;
    else entry.coaches += 1;
    entry.total += 1;
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

export function attributionSummary(rows: readonly AttributionRecord[]): {
  players: number;
  coaches: number;
  byContent: AttributionCountRow[];
  byTerm: AttributionCountRow[];
  bySource: AttributionCountRow[];
  byMedium: AttributionCountRow[];
  byCampaign: AttributionCountRow[];
} {
  const counted = rows.filter(isCountedAttribution);
  return {
    players: counted.filter((row) => row.kind === "player").length,
    coaches: counted.filter((row) => row.kind === "coach").length,
    byContent: countBy(counted, "utm_content"),
    byTerm: countBy(counted, "utm_term"),
    bySource: countBy(counted, "utm_source"),
    byMedium: countBy(counted, "utm_medium"),
    byCampaign: countBy(counted, "utm_campaign"),
  };
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function attributionCsv(rows: readonly AttributionRecord[]): string {
  const header = [
    "kind",
    "created_at",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "landing_page",
    "first_touch_at",
    "age_group",
    "state",
    "county",
  ];
  const lines = [header.join(",")];
  for (const row of rows.filter(isCountedAttribution)) {
    lines.push(
      [
        row.kind,
        row.createdAt.toISOString(),
        row.utmSource ?? "",
        row.utmMedium ?? "",
        row.utmCampaign ?? "",
        row.utmContent ?? "",
        row.utmTerm ?? "",
        row.landingPage ?? "",
        row.firstTouchAt?.toISOString() ?? "",
        row.ageGroup ?? "",
        row.state ?? "",
        row.county ?? "",
      ]
        .map((cell) => csvCell(cell))
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function attributionCsvHasPersonalData(csv: string): boolean {
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(csv)) return true;
  if (/player\s*#/i.test(csv)) return true;
  if (/\b(full_name|email|phone)\b/i.test(csv)) return true;
  return false;
}
