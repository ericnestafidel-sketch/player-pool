/**
 * Save-and-resume drafts and the one rescue email.
 * A parent draft never stores a child's name, email, or phone.
 * The rescue email sends at most once, only after a logged opt-in, and never after unsubscribe.
 */

export const DRAFT_RESUME_COOKIE = "pp_draft";

export const RESCUE_PURPOSE =
  "One email if this sign-up is still unfinished, with a link back to the same draft.";

export const RESCUE_STALL_MS = 60 * 60 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_RE =
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]\d{4}/;

export type DraftAudience = "parent" | "coach";

export type RescueDraft = {
  rescueOptIn: boolean;
  rescueOptInAt: Date | null;
  rescueSentAt: Date | null;
  resumeSentAt?: Date | null;
  unsubscribedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
  hasAddress: boolean;
};

export type CoachDraftPayload = {
  fullName: string;
  teamName: string;
  agesCoached: string;
  state: string;
  county: string;
  proofUrl: string;
  proofPlatform: string;
  proofTeamId: string;
  refName: string;
  refRole: string;
  refEmail: string;
  verifyByEmail: boolean;
  clubEmail: boolean;
  eligibility: boolean;
  safetyRules: boolean;
};

export type ParentDraftPayload = {
  sport: string;
  birthYear: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  state: string;
  county: string;
  pickupEvent: string;
  status: string;
  travelMiles: string;
  note: string;
  stats: { name: string; value: string }[];
  highlights: { url: string; title: string }[];
  availability: Record<string, string>;
  kind: string;
  lookingFor: string;
  primaryPosition: string;
  alsoPlays: string[];
  level: string;
  guardianAgreed: boolean;
  reviewAgreed: boolean;
  attribution: Record<string, string>;
};

export function normalizeDraftEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > 200 || !EMAIL_RE.test(email)) return null;
  return email;
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (CONTACT_RE.test(trimmed) || PHONE_RE.test(trimmed)) return "";
  return trimmed.slice(0, max);
}

function stringList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => text(item, 40))
    .filter(Boolean)
    .slice(0, max);
}

/** Parent draft fields a coach is allowed to see later are not in here. Contact-shaped text is dropped. */
export function parentDraftPayload(value: unknown): ParentDraftPayload {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const availability: Record<string, string> = {};
  if (raw.availability && typeof raw.availability === "object") {
    for (const [key, item] of Object.entries(raw.availability as Record<string, unknown>)) {
      if (item === "avail" || item === "busy") availability[key.slice(0, 20)] = item;
    }
  }
  const stats = Array.isArray(raw.stats)
    ? raw.stats.slice(0, 12).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        return [{ name: text(row.name, 40), value: text(row.value, 40) }];
      })
    : [];
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights.slice(0, 5).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        const url = text(row.url, 300);
        if (url && !/^https:\/\//i.test(url)) return [];
        return [{ url, title: text(row.title, 80) }];
      })
    : [];
  return {
    sport: text(raw.sport, 40),
    birthYear: text(raw.birthYear, 4),
    ageGroup: text(raw.ageGroup, 8),
    positions: stringList(raw.positions, 8),
    skillLevels: stringList(raw.skillLevels, 4),
    state: text(raw.state, 2).toUpperCase(),
    county: text(raw.county, 60),
    pickupEvent: text(raw.pickupEvent, 40),
    status: text(raw.status, 20),
    travelMiles: text(raw.travelMiles, 4),
    note: text(raw.note, 280),
    stats,
    highlights,
    availability,
    kind: text(raw.kind, 20),
    lookingFor: text(raw.lookingFor, 20),
    primaryPosition: text(raw.primaryPosition, 40),
    alsoPlays: stringList(raw.alsoPlays, 8),
    level: text(raw.level, 40),
    guardianAgreed: raw.guardianAgreed === true,
    reviewAgreed: raw.reviewAgreed === true,
    attribution: attributionRecord(raw.attribution),
  };
}

function attributionRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === "landing_page") {
      const path = typeof item === "string" ? item.trim().split("?")[0] ?? "" : "";
      if (path.startsWith("/") && !path.startsWith("//") && path.length <= 200) next[key] = path;
      continue;
    }
    if (key === "first_touch_at") {
      if (typeof item === "string" && !Number.isNaN(Date.parse(item))) next[key] = new Date(item).toISOString();
      continue;
    }
    if (!["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"].includes(key)) continue;
    const cleaned = text(item, 80);
    if (cleaned) next[key] = cleaned;
  }
  return next;
}

export function isDraftFirstPayload(payload: ParentDraftPayload | null | undefined): boolean {
  return payload?.kind === "draft-first";
}

export function coachDraftPayload(value: unknown): CoachDraftPayload {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const platform = text(raw.proofPlatform, 40);
  return {
    fullName: text(raw.fullName, 80),
    teamName: text(raw.teamName, 80),
    agesCoached: text(raw.agesCoached, 80),
    state: text(raw.state, 2).toUpperCase(),
    county: text(raw.county, 60),
    proofUrl: /^https:\/\//i.test(text(raw.proofUrl, 300)) ? text(raw.proofUrl, 300) : "",
    proofPlatform: platform === "usssa" || platform === "perfect-game" || platform === "gamechanger" ? platform : "",
    proofTeamId: text(raw.proofTeamId, 120),
    refName: text(raw.refName, 80),
    refRole: text(raw.refRole, 40),
    refEmail: normalizeDraftEmail(raw.refEmail) ?? "",
    verifyByEmail: raw.verifyByEmail === true || raw.verifyByEmail === "on",
    clubEmail: raw.clubEmail === true || raw.clubEmail === "on",
    eligibility: raw.eligibility === true || raw.eligibility === "on",
    safetyRules: raw.safetyRules === true || raw.safetyRules === "on",
  };
}

export function parentDraftFromForm(formData: FormData): ParentDraftPayload {
  const availability: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("weekend:") || typeof value !== "string") continue;
    if (value === "avail" || value === "busy") availability[key.slice("weekend:".length)] = value;
  }
  const statNames = formData.getAll("statName");
  const statValues = formData.getAll("statValue");
  const stats = [];
  for (let index = 0; index < Math.max(statNames.length, statValues.length); index += 1) {
    stats.push({ name: statNames[index], value: statValues[index] });
  }
  const urls = formData.getAll("highlightUrl");
  const titles = formData.getAll("highlightTitle");
  const highlights = [];
  for (let index = 0; index < Math.max(urls.length, titles.length); index += 1) {
    highlights.push({ url: urls[index], title: titles[index] });
  }
  return parentDraftPayload({
    sport: formData.get("sport"),
    birthYear: formData.get("birthYear"),
    ageGroup: formData.get("ageGroup"),
    positions: formData.getAll("positions"),
    skillLevels: [
      ...formData.getAll("skillLevel"),
      ...formData.getAll("skillLevel2"),
      ...formData.getAll("skillLevels"),
    ],
    state: formData.get("state"),
    county: formData.get("county"),
    pickupEvent: formData.get("pickupEvent"),
    status: formData.get("status"),
    travelMiles: formData.get("travelMiles"),
    note: formData.get("note"),
    stats,
    highlights,
    availability,
  });
}

export function coachDraftFromForm(formData: FormData): CoachDraftPayload {
  return coachDraftPayload({
    fullName: formData.get("fullName"),
    teamName: formData.get("teamName"),
    agesCoached: formData
      .getAll("agesCoached")
      .filter((value): value is string => typeof value === "string")
      .join(", "),
    state: formData.get("state"),
    county: formData.get("county"),
    proofUrl: formData.get("proofUrl"),
    proofPlatform: formData.get("proofPlatform"),
    proofTeamId: formData.get("proofTeamId"),
    refName: formData.get("refName"),
    refRole: formData.get("refRole"),
    refEmail: formData.get("refEmail"),
    verifyByEmail: formData.get("verifyByEmail"),
    clubEmail: formData.get("clubEmail"),
    eligibility: formData.get("agreement") ?? formData.get("eligibility"),
    safetyRules: formData.get("agreement") ?? formData.get("safetyRules"),
  });
}

export function rescueOptInChecked(formData: FormData): boolean {
  return formData.get("rescueOptIn") === "on";
}

/** One rescue email, only with a logged opt-in, an address, a stall, and no unsubscribe or completion. */
export function canSendRescue(draft: RescueDraft, now: Date): boolean {
  if (!draft.rescueOptIn || !draft.rescueOptInAt) return false;
  if (draft.rescueSentAt || draft.resumeSentAt || draft.unsubscribedAt || draft.completedAt) return false;
  if (!draft.hasAddress) return false;
  return now.getTime() - draft.updatedAt.getTime() >= RESCUE_STALL_MS;
}

export function resumeEmailCopy(input: { resumeUrl: string }): { subject: string; text: string } {
  const text = [
    "You asked us to save your Player Pool sign-up.",
    "",
    "Use this link to continue the same draft. It does not start over.",
    input.resumeUrl,
    "",
    "This email does not include a player's name, number, or contact information. The link is private.",
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: "Your Player Pool sign-up link", text };
}

export function rescueEmailCopy(input: {
  resumeUrl: string;
  unsubscribeUrl: string;
}): { subject: string; text: string } {
  const text = [
    "You asked for one email if you did not finish signing up for Player Pool. This is that email. We will not send another.",
    "",
    RESCUE_PURPOSE,
    "",
    "Your sign-up is still saved. Continue here:",
    input.resumeUrl,
    "",
    "Unsubscribe:",
    input.unsubscribeUrl,
    "",
    "The Player Pool team",
  ].join("\n");
  return { subject: "Finish your Player Pool sign-up", text };
}
