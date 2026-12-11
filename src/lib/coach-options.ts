export const ORGANIZATIONS = [
  "USSSA",
  "Perfect Game",
  "Independent / club",
  "Rec / park district",
  "Other",
] as const;

export const REFERENCE_ROLES = [
  "Another coach",
  "Program director / org admin",
  "Parent from current or recent team",
] as const;

export const BASEBALL_LEVELS = ["Major", "AAA", "AA", "A", "Rec / developing"] as const;

export const BASEBALL_POSITIONS = [
  "Pitcher",
  "Catcher",
  "First base",
  "Second base",
  "Shortstop",
  "Third base",
  "Left field",
  "Center field",
  "Right field",
  "Utility",
] as const;

export const BASEBALL_AGES = [
  "8U",
  "9U",
  "10U",
  "11U",
  "12U",
  "13U",
  "14U",
  "15U",
  "16U",
  "17U",
  "18U",
] as const;

/** Needs Board posts: 9U through 17U. Anything outside that range is rejected on a new post. */
export const BOARD_AGE_GROUPS: readonly string[] = BASEBALL_AGES.filter((label) => {
  const age = Number.parseInt(label, 10);
  return age >= 9 && age <= 17;
});

/** Player listings: 9U through 17U (Eric, Dec 10, 2026). Same list as the Needs Board. */
export const PLAYER_AGE_GROUPS: readonly string[] = BOARD_AGE_GROUPS;

/**
 * Age choices on the player form. A new listing gets 9U–17U. When editing a listing whose saved age is
 * outside that range (such as 8U or 18U), that age is added so the parent can keep it.
 */
export function playerAgeOptions(savedAge?: string | null): string[] {
  const options = [...PLAYER_AGE_GROUPS];
  const saved = savedAge?.trim() ?? "";
  if (saved && !options.includes(saved)) options.push(saved);
  return options;
}

/** Coach signup: 9U–17U, plus "Multiple" for a coach who coaches several ages. */
export const COACH_SIGNUP_AGE_GROUPS: readonly string[] = [...BOARD_AGE_GROUPS, "Multiple"];

/** Coach profile "ages coached": 9U–17U, plus any older age the coach already has saved (8U, 18U). */
export function coachProfileAgeOptions(savedAges: readonly string[] = []): string[] {
  const options: string[] = [...BOARD_AGE_GROUPS];
  for (const age of savedAges) if (age && !options.includes(age)) options.push(age);
  return options;
}

/** Coach search age filter: 9U–17U, plus the age a saved search or link already filters on. */
export function searchAgeOptions(current?: string | null): string[] {
  return playerAgeOptions(current);
}

/**
 * Age choices for the Needs Board form. A new post gets 9U–17U. When editing an older post
 * whose age is a legacy label (such as "13U+"), that label is added so the coach can keep it.
 */
export function boardAgeOptions(existingAge?: string | null): string[] {
  const options = [...BOARD_AGE_GROUPS];
  const existing = existingAge?.trim() ?? "";
  if (existing && !options.includes(existing)) options.push(existing);
  return options;
}

/** True when an age is an older label that is no longer offered on new posts. */
export function isLegacyBoardAge(age: string | null | undefined): boolean {
  const value = age?.trim() ?? "";
  return value.length > 0 && !BOARD_AGE_GROUPS.includes(value);
}

/**
 * Player age groups that match a Needs Board post's age, for parent alerts.
 * "13U+" matches 13U through 17U, and "Multiple" matches every age. Anything else matches exactly.
 */
export function playerAgesForBoardAge(boardAge: string): string[] {
  const age = boardAge.trim();
  if (age === "Multiple") return [...BASEBALL_AGES];
  if (age === "13U+") {
    return BASEBALL_AGES.filter((label) => {
      const n = Number.parseInt(label, 10);
      return n >= 13 && n <= 17;
    });
  }
  return [age];
}
