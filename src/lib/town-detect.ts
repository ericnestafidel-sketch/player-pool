import { CENSUS_PLACES_STRONG, CENSUS_PLACES_WEAK } from "@/lib/census-places";
import { allCountyNames } from "@/lib/counties";
import { STRONG_TOWN_NAMES, WEAK_TOWN_NAMES } from "@/lib/town-names";

/**
 * Town and city detection for Coach Needs Board text (notes and event names). Location on a Need is
 * county only, so a note that names a town is rejected.
 *
 * Word lists: the hand-written lists in town-names.ts plus every Indiana, Illinois, and Ohio place in the
 * Census Gazetteer (census-places.ts), matched on word boundaries.
 *  - strong names are rarely ordinary words and count anywhere in the text.
 *  - weak names are also ordinary words, short, or county names (Union, Normal, Marion). They count only
 *    after a place word such as "in", "at", "from", or "near", written with a capital letter.
 * County names stay allowed: "Boone County", "Boone and Hendricks counties", and "Marion Co." are removed
 * before the check. State names are never flagged.
 *
 * Limits: a town that is not in the Census list (a neighborhood, a subdivision, a nickname we did not add)
 * is not caught. A weak name written in lowercase with no place phrase is not caught. A team or tournament
 * name that contains a town name is caught, by design.
 */

/** Never flagged: states, countries, big out-of-state cities, and baseball brands that are also place names. */
const NEVER_FLAGGED = new Set([
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida",
  "georgia", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine",
  "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri", "montana", "nebraska",
  "nevada", "new hampshire", "new jersey", "new mexico", "new york", "north carolina", "north dakota", "ohio",
  "oklahoma", "oregon", "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas",
  "utah", "vermont", "virginia", "washington", "west virginia", "wisconsin", "wyoming", "dakota", "carolina",
  "usa", "america", "canada", "mexico", "belgium", "london", "toronto", "moscow", "memphis", "denver",
  "detroit", "philadelphia", "baltimore", "atlanta", "austin", "omaha", "cooperstown", "louisville", "wilson",
  "easton", "franklin", "rawlings", "mizuno", "marucci", "demarini", "nike", "adidas", "jerusalem", "athens",
  "columbia", "florence", "paris", "lincoln", "jackson", "phoenix", "orlando", "nashville", "dallas", "houston",
  "ontario", "versailles", "milan", "naples", "oxford", "lancaster", "plymouth",
]);

/** Nicknames for local cities that are not in the lists. */
const ALIASES = ["indy", "naptown", "chicagoland", "cincy", "cbus", "ft wayne", "ft. wayne", "nwi"];

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
}

function variants(name: string): string[] {
  const out = new Set<string>([name]);
  for (const [abbr, full] of [["st.", "saint"], ["mt.", "mount"], ["ft.", "fort"]] as const) {
    if (name.startsWith(abbr + " ")) {
      const rest = name.slice(abbr.length + 1);
      out.add(abbr.slice(0, -1) + " " + rest);
      out.add(full + " " + rest);
    }
  }
  return [...out];
}

function buildSets(): { strong: Set<string>; weak: Set<string> } {
  const strong = new Set<string>();
  const weak = new Set<string>();
  const add = (target: Set<string>, name: string) => {
    for (const v of variants(normalizeName(name))) if (v && !NEVER_FLAGGED.has(v)) target.add(v);
  };
  for (const name of STRONG_TOWN_NAMES) add(strong, name);
  for (const name of ALIASES) add(strong, name);
  for (const name of CENSUS_PLACES_STRONG) add(strong, name);
  for (const name of WEAK_TOWN_NAMES) add(weak, name);
  for (const name of CENSUS_PLACES_WEAK) add(weak, name);
  for (const name of [...weak]) if (strong.has(name)) weak.delete(name);
  // The hand-written strong list wins over a census name that was sorted into the weak tier.
  for (const name of STRONG_TOWN_NAMES) {
    const n = normalizeName(name);
    if (weak.has(n)) {
      weak.delete(n);
      strong.add(n);
    }
  }
  return { strong, weak };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function alternation(names: Iterable<string>): string {
  return [...names]
    .sort((a, b) => b.length - a.length)
    .map((name) => escapeRegExp(name).replace(/ /g, "\\s+"))
    .join("|");
}

type Detector = { strongRe: RegExp; weak: Set<string>; countyRe: RegExp };
let detector: Detector | null = null;

function load(): Detector {
  if (detector) return detector;
  const { strong, weak } = buildSets();
  const strongRe = new RegExp("(?<![a-z0-9])(?:" + alternation(strong) + ")(?![a-z0-9])", "i");
  const county = allCountyNames()
    .sort((a, b) => b.length - a.length)
    .map((name) => escapeRegExp(name).replace(/ /g, "[\\s-]*").replace(/st\\\./g, "(?:st\\.?|saint)"))
    .join("|");
  const one = "(?:" + county + ")";
  const countyRe = new RegExp(
    "(?<![a-z0-9])" + one + "(?:\\s*(?:,|and|or|&)\\s*" + one + ")*\\s+(?:county|counties|co\\b\\.?)(?![a-z0-9])",
    "gi",
  );
  detector = { strongRe, weak, countyRe };
  return detector;
}

const PREPOSITIONS =
  "(?:[Ii]n|[Aa]t|[Ff]rom|[Nn]ear|[Aa]round|[Bb]y|[Tt]o|[Vv]s\\.?|[Vv]ersus|[Oo]utside(?:\\s+of)?|[Oo]ut\\s+of|(?:[Nn]orth|[Ss]outh|[Ee]ast|[Ww]est)\\s+of|[Cc]lose\\s+to|[Bb]ased\\s+in|[Ll]ives?\\s+in|[Hh]ometown(?:\\s+is|:)?|(?:[Tt]own|[Cc]ity)\\s+of)";
const PLACE_AFTER_PREP = new RegExp(
  "\\b" + PREPOSITIONS + "\\s+(?:the\\s+)?([A-Z][A-Za-z'.-]*(?:\\s+[A-Z][A-Za-z'.-]*){0,2})",
  "g",
);

/** The first town or city name found in the text, lowercase, or null. County and state names are fine. */
export function findTownMention(value: string): string | null {
  const { strongRe, weak, countyRe } = load();
  const text = value.replace(/[\u2018\u2019]/g, "'").replace(countyRe, " ");
  const strongHit = strongRe.exec(text);
  if (strongHit) return normalizeName(strongHit[0]);
  for (const match of text.matchAll(PLACE_AFTER_PREP)) {
    const words = (match[1] ?? "").replace(/[.,]+$/, "").split(/\s+/);
    for (let take = Math.min(3, words.length); take >= 1; take -= 1) {
      const candidate = normalizeName(words.slice(0, take).join(" ").replace(/[.,]+$/, ""));
      if (weak.has(candidate)) return candidate;
    }
  }
  return null;
}

export function boardTownError(value: string, label = "Notes"): string | null {
  return findTownMention(value)
    ? `${label} cannot include a town or city name. Use the county only.`
    : null;
}
