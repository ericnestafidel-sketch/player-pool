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

/** Coach signup: every age 8U–18U, plus "Multiple" for a coach who coaches several ages. */
export const COACH_SIGNUP_AGE_GROUPS: readonly string[] = [...BASEBALL_AGES, "Multiple"];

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
 * "13U+" matches 13U through 18U, and "Multiple" matches every age. Anything else matches exactly.
 */
export function playerAgesForBoardAge(boardAge: string): string[] {
  const age = boardAge.trim();
  if (age === "Multiple") return [...BASEBALL_AGES];
  if (age === "13U+") {
    return BASEBALL_AGES.filter((label) => Number.parseInt(label, 10) >= 13);
  }
  return [age];
}
