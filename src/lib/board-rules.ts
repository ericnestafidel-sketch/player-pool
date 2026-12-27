import { boardOnBehalfNoteError, privateTextError } from "@/lib/player-rules";
import { canonicalCounty, isBoardState } from "@/lib/counties";
import { isUsState } from "@/lib/states";
import { formatLocation } from "@/lib/location";
import { formatPositions } from "@/lib/positions";
import { boardTownError } from "@/lib/town-detect";
import { indianaCalendar, indianaStart } from "@/lib/seasons";

const NOTE_MAX = 500;
const URL_RE = /(?:https?:\/\/|www\.)\S+/i;

export function boardNoteError(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (text.length > NOTE_MAX) return `Keep notes under ${NOTE_MAX} characters.`;
  const contact = privateTextError(text, "Notes");
  if (contact) return contact;
  if (URL_RE.test(text)) return "Notes cannot include a link. Message through Player Pool instead.";
  // Same stricter check the admin post-on-behalf API uses: links and social names, person and school
  // names, and town or city names (county only).
  return boardOnBehalfNoteError(text, "Notes");
}

export function boardFieldError(input: {
  teamName: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  state: string;
  county: string;
  notes: string;
  ageLabels: string[];
  levelLabels: string[];
  positionLabels: string[];
  allowAnyUsState?: boolean;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.teamName.trim().length < 2) errors.teamName = "Enter the team name.";
  if (!input.ageLabels.includes(input.ageGroup)) errors.ageGroup = "Choose an age group.";
  const positions = input.positionLabels.filter((label) => input.positions.includes(label));
  if (positions.length === 0) errors.positions = "Choose at least one position.";
  const levelError = needSkillLevelError(input.skillLevels, input.levelLabels);
  if (levelError) errors.skillLevels = levelError;
  const state = input.state.trim().toUpperCase();
  if (input.allowAnyUsState) {
    if (!isUsState(state)) errors.state = "Choose a state.";
    else if (!canonicalCounty(state, input.county)) {
      errors.county = "Choose a county from the list. County only, no town or address.";
    }
  } else if (!isBoardState(state)) errors.state = "Choose Indiana, Illinois, or Ohio.";
  else if (!canonicalCounty(input.state, input.county)) errors.county = "Choose a county from the list. County only, no town or address.";
  const note = boardNoteError(input.notes);
  if (note) errors.notes = note;
  return errors;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function indianaToday(now: Date): string {
  const { year, month, day } = indianaCalendar(now);
  return formatIso(year, month, day);
}

export function shiftIsoDate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return formatIso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

function formatIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
}

/** Optional Needed by date. Blank is allowed. A filled value must be YYYY-MM-DD. */
export function neededByError(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!isIsoDate(text)) return "Choose a needed-by date, or leave it blank.";
  return null;
}

/** Checkbox values from the coach form or admin API. Anything else is false. */
export function parseFillIn(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value !== "string") return false;
  const text = value.trim().toLowerCase();
  return text === "on" || text === "true" || text === "1" || text === "yes";
}

/** First instant after the close date, Indiana time. The need is hidden from then on. */
export function closeInstant(closesOn: string): Date {
  const next = shiftIsoDate(closesOn, 1);
  const [year, month, day] = next.split("-").map(Number);
  return indianaStart(year, month, day);
}

export function boardEventError(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (text.length > 80) return "Keep the event name under 80 characters.";
  const contact = privateTextError(text, "Event name");
  if (contact) return contact;
  if (URL_RE.test(text)) return "Event name cannot include a link.";
  return boardTownError(text, "Event name");
}

export function boardSchedule(input: {
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: string;
  eventName: string;
}): { errors: Record<string, string>; closesOn: string; playersNeeded: number } {
  const errors: Record<string, string> = {};
  const startsOn = input.startsOn.trim();
  const endsOn = input.endsOn.trim();
  if (!isIsoDate(startsOn)) errors.startsOn = "Choose the event start date.";
  if (!isIsoDate(endsOn)) errors.endsOn = "Choose the event end date.";
  if (!errors.startsOn && !errors.endsOn && endsOn < startsOn) {
    errors.endsOn = "The end date cannot be before the start date.";
  }
  let closesOn = input.closesOn.trim();
  if (!closesOn && !errors.startsOn) closesOn = shiftIsoDate(startsOn, -1);
  if (!isIsoDate(closesOn)) errors.closesOn = "Choose a close date, or leave it blank to use the day before the start.";
  else if (!errors.endsOn && closesOn > endsOn) errors.closesOn = "The close date cannot be after the end date.";
  const players = Number(input.playersNeeded.trim());
  if (!/^\d+$/.test(input.playersNeeded.trim()) || !Number.isInteger(players) || players < 1 || players > 99) {
    errors.playersNeeded = "Enter how many players you need, from 1 to 99.";
  }
  const event = boardEventError(input.eventName);
  if (event) errors.eventName = event;
  return { errors, closesOn, playersNeeded: players };
}

/**
 * Non-blocking warning. The close date is the last day the Need is listed, and it defaults to the day
 * before the event start, so a close date before the start is allowed. It does mean the Need leaves the
 * board before the event begins, which is easy to do by mistake, so we point it out.
 */
export function boardCloseWarning(startsOn: string, closesOn: string): string | null {
  const start = startsOn.trim();
  const close = closesOn.trim();
  if (!isIsoDate(start) || !isIsoDate(close)) return null;
  if (close >= start) return null;
  return `Heads up: the close date (${formatNeedDay(close)}) is before the event starts (${formatNeedDay(start)}), so this need will leave the board before the event begins. That is allowed. If you want it listed until the event, pick a close date on or after the start date.`;
}

function shortDate(iso: string): { month: string; day: number; year: number } {
  const [year, month, day] = iso.split("-").map(Number);
  const label = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
  return { month: label, day, year };
}

export function formatNeedRange(startsOn: string, endsOn: string): string {
  const start = shortDate(startsOn);
  const end = shortDate(endsOn);
  if (start.year === end.year && start.month === end.month && start.day === end.day) {
    return `${start.month} ${start.day}`;
  }
  if (start.year === end.year && start.month === end.month) return `${start.month} ${start.day}–${end.day}`;
  if (start.year === end.year) return `${start.month} ${start.day}–${end.month} ${end.day}`;
  return `${start.month} ${start.day}, ${start.year}–${end.month} ${end.day}, ${end.year}`;
}

export function formatNeedDay(iso: string): string {
  const day = shortDate(iso);
  return `${day.month} ${day.day}`;
}

const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Full calendar date for confirmations and emails, for example "March 15, 2027". */
export function formatLongDate(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const [year, month, day] = iso.split("-").map(Number);
  const name = LONG_MONTHS[month - 1];
  if (!name) return iso;
  return `${name} ${day}, ${year}`;
}

/**
 * Skill levels kept on a Need. Blank entries are dropped. Zero, one, or two labels are allowed;
 * this does not decide whether the labels are on the site's list.
 */
export function normalizeNeedSkillLevels(skillLevels: readonly string[]): string[] {
  return skillLevels.map((level) => level.trim()).filter(Boolean);
}

/** Empty is allowed. Every remaining label must be on the list, with no duplicates, and at most two. */
export function needSkillLevelError(skillLevels: readonly string[], levelLabels: readonly string[]): string | null {
  const levels = normalizeNeedSkillLevels(skillLevels);
  if (levels.some((level) => !levelLabels.includes(level))) return "Choose a USSSA skill level from the list.";
  if (new Set(levels).size !== levels.length) return "Choose two different USSSA skill levels.";
  if (levels.length > 2) return "Choose at most two USSSA skill levels.";
  return null;
}

/** Display labels for a Need. Blank entries are skipped, and the same level is shown once. */
export function needSkillLevelLabels(levels: readonly string[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const level of levels) {
    const text = level.trim();
    if (!text) continue;
    const label = text.startsWith("USSSA ") ? text : `USSSA ${text}`;
    if (seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels;
}

/** Public list line. Team name, notes, and contact details are not included. */
export function boardNeedLine(input: {
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string;
  state: string;
  eventName: string | null;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  closesOn: string;
}): string {
  const levels = needSkillLevelLabels(input.skillLevels).join(" / ");
  const event = input.eventName?.trim() ? `${input.eventName.trim()} · ` : "";
  return [
    input.ageGroup,
    formatPositions(input.positions),
    ...(levels ? [levels] : []),
    formatLocation(input.county, input.state),
    `${event}${formatNeedRange(input.startsOn, input.endsOn)}`,
    `${input.playersNeeded} needed`,
    `closes ${formatNeedDay(input.closesOn)}`,
  ].join(" · ");
}

export function openNeedsCopy(total: number, states: string[]): string {
  if (total <= 0) return "No open needs right now — check back soon.";
  const noun = total === 1 ? "need" : "needs";
  return `${total} open ${noun} in ${states.join("/")} right now.`;
}

export function needStillOpen(closesOn: string, endsOn: string, now: Date): boolean {
  const today = indianaToday(now);
  return closesOn >= today && endsOn >= today;
}

/** Season end or 60 days from now, whichever is sooner. */
export function boardExpiresAt(now: Date, seasonExpiresAt: Date | null, neededThrough: Date | null): Date {
  const sixty = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  let expires = sixty;
  if (seasonExpiresAt && seasonExpiresAt < expires) expires = seasonExpiresAt;
  if (neededThrough && neededThrough < expires) expires = neededThrough;
  return expires;
}

/** Title line for a Need on the list and the detail page. Age and positions only. */
export function boardNeedTitle(input: { ageGroup: string; positions: string[] }): string {
  return [input.ageGroup, formatPositions(input.positions)].filter(Boolean).join(" · ");
}

/** Chips under the title: USSSA level(s) when the Need lists any, then county and state. */
export function boardNeedChips(input: { skillLevels: string[]; county: string; state: string }): string[] {
  return [...needSkillLevelLabels(input.skillLevels), formatLocation(input.county, input.state)];
}

/** One line per fact: the coach's event line (if any), players needed, dates, close date. */
export function boardNeedFacts(input: {
  eventName: string | null;
  startsOn: string;
  endsOn: string;
  playersNeeded: number;
  closesOn: string;
}): string[] {
  const event = input.eventName?.trim();
  return [
    ...(event ? [event] : []),
    input.playersNeeded === 1 ? "1 player needed" : input.playersNeeded + " players needed",
    formatNeedRange(input.startsOn, input.endsOn),
    "Closes " + formatNeedDay(input.closesOn),
  ];
}

export type NeedState = "open" | "filled" | "closed";

/** Filled = the coach closed the post. Closed = past its close date or end date. */
export function boardNeedState(
  input: { closedAt: Date | null; closesOn: string; endsOn: string },
  now: Date,
): NeedState {
  if (input.closedAt) return "filled";
  return needStillOpen(input.closesOn, input.endsOn, now) ? "open" : "closed";
}

/** Greyed-out Needs stay on the list for this many days after they are filled or close. */
export const INACTIVE_NEED_DAYS = 30;

/** Open Needs first (newest first), then filled or closed Needs (most recently ended first). */
export function sortBoardPosts<T extends { needState: NeedState; createdAt: Date; closedAt: Date | null; closesOn: string }>(
  posts: T[],
): T[] {
  const endKey = (post: T) => (post.closedAt ? post.closedAt.getTime() : Date.parse(post.closesOn + "T00:00:00Z"));
  return [...posts].sort((a, b) => {
    const aOpen = a.needState === "open";
    const bOpen = b.needState === "open";
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    if (aOpen) return b.createdAt.getTime() - a.createdAt.getTime();
    return endKey(b) - endKey(a);
  });
}

