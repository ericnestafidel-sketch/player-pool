import { indianaToday, shiftIsoDate, formatNeedDay } from "@/lib/board-rules";
import { seasonLabelForDate, type OpenNeedHighlight } from "@/lib/board";
import { needPlaceLabel } from "@/components/night-need-card";
import { formatPositions } from "@/lib/positions";

export const NEEDED_SOON_DAYS = 14;
export const NEEDED_SOON_LIMIT = 4;

type TickerNeed = Pick<OpenNeedHighlight, "ageGroup" | "county" | "state"> &
  Partial<Pick<OpenNeedHighlight, "id" | "neededBy" | "fillIn" | "createdAt">>;

function isoWeekday(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function formatNeedWeekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function formatNeedWeekdayDate(iso: string): string {
  return `${formatNeedWeekday(iso)} ${formatNeedDay(iso)}`;
}

/** Friday of the Fri–Sun window that is current or still upcoming, Indiana calendar. */
function currentWeekendFriday(today: string): string {
  const dow = isoWeekday(today);
  if (dow === 5) return today;
  if (dow === 6) return shiftIsoDate(today, -1);
  if (dow === 0) return shiftIsoDate(today, -2);
  return shiftIsoDate(today, 5 - dow);
}

function inWeekend(neededBy: string, friday: string): boolean {
  return neededBy >= friday && neededBy <= shiftIsoDate(friday, 2);
}

/** True when neededBy is today through 14 days out, Indiana time. */
export function isNeededSoonUrgent(neededBy: string | null | undefined, now = new Date()): boolean {
  if (!neededBy) return false;
  const today = indianaToday(now);
  const until = shiftIsoDate(today, NEEDED_SOON_DAYS);
  return neededBy >= today && neededBy <= until;
}

/** "This weekend" or "Next weekend" when neededBy falls in those Fri–Sun windows. */
export function neededSoonWeekendPhrase(neededBy: string, now = new Date()): "This weekend" | "Next weekend" | null {
  const today = indianaToday(now);
  const thisFriday = currentWeekendFriday(today);
  if (inWeekend(neededBy, thisFriday)) return "This weekend";
  if (inWeekend(neededBy, shiftIsoDate(thisFriday, 7))) return "Next weekend";
  return null;
}

function compareUrgent(a: OpenNeedHighlight, b: OpenNeedHighlight): number {
  const byDate = (a.neededBy ?? "").localeCompare(b.neededBy ?? "");
  if (byDate !== 0) return byDate;
  return b.createdAt.getTime() - a.createdAt.getTime();
}

function isUrgentFillIn(need: TickerNeed, now: Date): boolean {
  return Boolean(need.fillIn) && isNeededSoonUrgent(need.neededBy, now);
}

function tickerWhenLabel(need: TickerNeed, now: Date): string | null {
  if (!need.neededBy || !isNeededSoonUrgent(need.neededBy, now)) return null;
  return neededSoonWeekendPhrase(need.neededBy, now) ?? neededSoonUrgentDateLabel(need.neededBy);
}

function neededSoonUrgentDateLabel(neededBy: string): string {
  return `Needed by ${formatNeedWeekdayDate(neededBy)}`;
}

function tickerItem(need: TickerNeed, now: Date): string {
  const place = `${need.ageGroup} ${needPlaceLabel(need.county, need.state)}`;
  if (!isUrgentFillIn(need, now)) return place;
  const when = tickerWhenLabel(need, now);
  return when ? `SUB ${place} · ${when}` : `SUB ${place}`;
}

/** Ticker line: live count, then urgent fill-ins, then other open Needs as age + county/state only. */
export function tickerCopy(count: number, needs: readonly TickerNeed[], now = new Date()): string {
  const total = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  const head = `${total} TEAMS NEED PLAYERS`;
  const urgentFillIns = needs
    .map((need, index) => ({ need, index }))
    .filter(({ need }) => isUrgentFillIn(need, now))
    .sort((a, b) => {
      const byDate = (a.need.neededBy ?? "").localeCompare(b.need.neededBy ?? "");
      if (byDate !== 0) return byDate;
      const aCreated = a.need.createdAt?.getTime() ?? 0;
      const bCreated = b.need.createdAt?.getTime() ?? 0;
      if (aCreated !== bCreated) return bCreated - aCreated;
      return a.index - b.index;
    });
  const urgentKeys = new Set(urgentFillIns.map(({ need, index }) => need.id ?? `idx:${index}`));
  const rest = needs.filter((need, index) => !urgentKeys.has(need.id ?? `idx:${index}`));
  const items = [...urgentFillIns.map(({ need }) => tickerItem(need, now)), ...rest.map((need) => tickerItem(need, now))];
  return [head, ...items].join(" • ");
}

/**
 * Up to 4 homepage cards. Urgent fill-in Needs (neededBy in the next 14 days) come first, soonest first,
 * then other urgent Needs, then newest open Needs fill any remaining slots.
 */
export function selectNeededSoon(needs: readonly OpenNeedHighlight[], now = new Date()): OpenNeedHighlight[] {
  const today = indianaToday(now);
  const until = shiftIsoDate(today, NEEDED_SOON_DAYS);
  const inWindow = (need: OpenNeedHighlight) =>
    Boolean(need.neededBy) && (need.neededBy as string) >= today && (need.neededBy as string) <= until;
  const urgentFillIns = needs.filter((need) => need.fillIn && inWindow(need)).sort(compareUrgent);
  const otherUrgent = needs.filter((need) => !need.fillIn && inWindow(need)).sort(compareUrgent);
  const picked: OpenNeedHighlight[] = [];
  const seen = new Set<string>();
  for (const need of [...urgentFillIns, ...otherUrgent]) {
    if (picked.length >= NEEDED_SOON_LIMIT) break;
    picked.push(need);
    seen.add(need.id);
  }
  const newest = [...needs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const need of newest) {
    if (picked.length >= NEEDED_SOON_LIMIT) break;
    if (seen.has(need.id)) continue;
    picked.push(need);
    seen.add(need.id);
  }
  return picked;
}

export function neededSoonDateLabel(
  need: Pick<OpenNeedHighlight, "neededBy" | "startsOn">,
  now = new Date(),
): string | null {
  if (need.neededBy) {
    if (isNeededSoonUrgent(need.neededBy, now)) {
      const day = formatNeedWeekdayDate(need.neededBy);
      const weekend = neededSoonWeekendPhrase(need.neededBy, now);
      if (weekend) return `${weekend} · ${day}`;
      return `Needed by ${day}`;
    }
    return `Needed by ${formatNeedDay(need.neededBy)}`;
  }
  const season = seasonLabelForDate(need.startsOn);
  if (season) return season;
  if (need.startsOn) return formatNeedDay(need.startsOn);
  return null;
}

export function neededSoonFillInBadge(
  need: Pick<OpenNeedHighlight, "fillIn" | "neededBy">,
  now = new Date(),
): { label: string; urgent: boolean } | null {
  if (!need.fillIn) return null;
  if (isNeededSoonUrgent(need.neededBy, now)) return { label: "SUB NEEDED", urgent: true };
  return { label: "Fill-in", urgent: false };
}

export function neededSoonPositionLabel(positions: readonly string[]): string | null {
  const labels = positions.map((position) => position.trim()).filter(Boolean);
  if (labels.length === 0) return null;
  return formatPositions([...labels]);
}

export function seeAllOpeningsCopy(count: number): string {
  const total = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  return `See all ${total} openings →`;
}
