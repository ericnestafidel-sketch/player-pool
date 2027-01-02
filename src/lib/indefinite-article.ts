/**
 * a/an for phrases that start with an age group or skill level.
 * 8U is "eight", 11U is "eleven", and AA is read as the letter A.
 */

const AGE_GROUP_SOUND: Record<string, string> = {
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "11": "eleven",
  "12": "twelve",
  "13": "thirteen",
  "14": "fourteen",
  "15": "fifteen",
  "16": "sixteen",
  "17": "seventeen",
  "18": "eighteen",
};

/** Letter names whose spoken form starts with a vowel sound. */
const LETTER_AN = new Set(["A", "E", "F", "H", "I", "L", "M", "N", "O", "R", "S", "X"]);

function firstToken(phrase: string): string {
  return phrase.trim().split(/\s+/)[0] ?? "";
}

function spokenLead(token: string): string {
  const age = /^(\d{1,2})U$/i.exec(token);
  if (age?.[1] && AGE_GROUP_SOUND[age[1]]) return AGE_GROUP_SOUND[age[1]] ?? token;
  if (/^[A-Za-z]{1,3}$/.test(token) && token === token.toUpperCase()) {
    return LETTER_AN.has(token[0] ?? "") ? "ay" : "bee";
  }
  return token;
}

function startsWithVowelSound(spoken: string): boolean {
  const word = spoken.trim().toLowerCase();
  if (!word) return false;
  if (/^(honest|hour|heir|honor)/.test(word)) return true;
  if (/^(uni([^n]|$)|use|user|usual|europe|one|once)/.test(word)) return false;
  return /^[aeiou]/.test(word);
}

/** "a" or "an" for the phrase that follows. */
export function indefiniteArticle(phrase: string): "a" | "an" {
  return startsWithVowelSound(spokenLead(firstToken(phrase))) ? "an" : "a";
}

/** "an 11U shortstop", "a 12U catcher", "an AA player". */
export function withIndefiniteArticle(phrase: string): string {
  const trimmed = phrase.trim();
  if (!trimmed) return trimmed;
  return `${indefiniteArticle(trimmed)} ${trimmed}`;
}
