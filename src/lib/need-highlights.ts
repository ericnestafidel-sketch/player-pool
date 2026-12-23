import { indianaToday, shiftIsoDate, formatNeedDay } from "@/lib/board-rules";
import { seasonLabelForDate, type OpenNeedHighlight } from "@/lib/board";
import { needPlaceLabel } from "@/components/night-need-card";
import { formatPositions } from "@/lib/positions";

export const NEEDED_SOON_DAYS = 14;
export const NEEDED_SOON_LIMIT = 4;

/** Ticker line: live count, then latest open Needs as age + county/state only. */
export function tickerCopy(
  count: number,
  needs: readonly Pick<OpenNeedHighlight, "ageGroup" | "county" | "state">[],
): string {
  const total = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  const head = `${total} TEAMS NEED PLAYERS`;
  const items = needs.map((need) => `${need.ageGroup} ${needPlaceLabel(need.county, need.state)}`);
  return [head, ...items].join(" • ");
}

/**
 * Up to 4 homepage cards. Needs with neededBy in the next 14 days come first (soonest first),
 * then newest open Needs fill any remaining slots so the strip is not empty while Needs exist.
 */
export function selectNeededSoon(needs: readonly OpenNeedHighlight[], now = new Date()): OpenNeedHighlight[] {
  const today = indianaToday(now);
  const until = shiftIsoDate(today, NEEDED_SOON_DAYS);
  const urgent = needs
    .filter((need) => Boolean(need.neededBy) && (need.neededBy as string) >= today && (need.neededBy as string) <= until)
    .sort((a, b) => {
      const byDate = (a.neededBy ?? "").localeCompare(b.neededBy ?? "");
      if (byDate !== 0) return byDate;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
  const picked: OpenNeedHighlight[] = [];
  const seen = new Set<string>();
  for (const need of urgent) {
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

export function neededSoonDateLabel(need: Pick<OpenNeedHighlight, "neededBy" | "startsOn">): string | null {
  if (need.neededBy) return `Needed by ${formatNeedDay(need.neededBy)}`;
  const season = seasonLabelForDate(need.startsOn);
  if (season) return season;
  if (need.startsOn) return formatNeedDay(need.startsOn);
  return null;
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
