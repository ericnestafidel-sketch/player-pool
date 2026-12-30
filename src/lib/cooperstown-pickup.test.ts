import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseSlimCoachApplication } from "@/lib/coach-application";
import {
  PICKUP_COACH_APPLY_PATH,
  PICKUP_EVENT,
  PICKUP_LANDING_PATH,
  PICKUP_LOGO_SRC,
  PICKUP_REF,
  PICKUP_SIGNUP_PATH,
  PICKUP_SPOTS,
  pickupListingFromSearch,
  pickupSignupFromSearch,
  pickupAlertCopy,
  pickupFitsPlayer,
  pickupSignupHref,
  pickupSpotsCopy,
  pickupSpotsLeft,
} from "@/lib/cooperstown-pickup";
import { listingFromSearch, parseParentDraftScreen1, screen1FieldErrors } from "@/lib/parent-draft-screen1";
import { parsePlayerForm, type SportConfig } from "@/lib/player-rules";
import { normalizeSignupSource } from "@/lib/signup-source";
import { isMetaPixelMarketingPath } from "@/lib/meta-pixel";
import { LEGAL_VERSION } from "@/lib/legal";

const baseball: SportConfig = {
  slug: "baseball",
  label: "Baseball",
  ageLabels: ["12U"],
  levelLabels: ["Major"],
  positionLabels: ["Pitcher"],
};

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const item of value) data.append(key, item);
    } else {
      data.set(key, value);
    }
  }
  return data;
}

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Dreaming Dawgs logo is in public assets", () => {
  assert.equal(PICKUP_LOGO_SRC, "/dreaming-dawgs-logo.jpeg");
  assert.equal(existsSync(path.join(process.cwd(), "public/dreaming-dawgs-logo.jpeg")), true);
});

test("homepage keeps the hero and adds a Cooperstown Pickup card below it", () => {
  const home = read("src/app/(public)/page.tsx");
  const hero = home.indexOf("<HomeHero");
  const card = home.indexOf("<CooperstownPickupCard");
  assert.ok(hero > 0);
  assert.ok(card > hero);
  assert.match(home, /Indiana, Illinois, and Ohio|launchStates/);
  assert.match(read("src/components/cooperstown-pickup-card.tsx"), /PICKUP_LANDING_PATH/);
  assert.match(read("src/components/home-hero.tsx"), /HomeHero|hero/);
});

test("regular parent listings stay IN/IL/OH and pickup listings unlock 50 states", () => {
  const regular = parseParentDraftScreen1({
    listing: "",
    ageGroup: "12U",
    state: "CA",
    county: "Los Angeles",
    primaryPosition: "Pitcher",
    lookingFor: "both",
  });
  assert.equal(regular.state, "");
  assert.match(screen1FieldErrors({ ...regular, listing: "" }).state ?? "", /Indiana, Illinois, or Ohio/);

  const pickup = parseParentDraftScreen1({
    listing: PICKUP_EVENT,
    ageGroup: "12U",
    state: "CA",
    county: "Los Angeles",
    primaryPosition: "Pitcher",
    lookingFor: "both",
  });
  assert.equal(pickup.listing, PICKUP_EVENT);
  assert.equal(pickup.state, "CA");
  assert.equal(pickup.county, "Los Angeles");
  assert.equal(screen1FieldErrors(pickup).state, undefined);

  const regularForm = parsePlayerForm(
    form({
      sport: "baseball",
      birthYear: "2015",
      ageGroup: "12U",
      positions: ["Pitcher"],
      skillLevel: "Major",
      state: "CA",
      county: "Los Angeles",
      status: "full",
    }),
    [baseball],
    new Date("2026-12-27T15:00:00Z"),
  );
  assert.equal(regularForm.ok, false);

  const pickupForm = parsePlayerForm(
    form({
      sport: "baseball",
      birthYear: "2015",
      ageGroup: "12U",
      positions: ["Pitcher"],
      skillLevel: "Major",
      pickupEvent: PICKUP_EVENT,
      state: "CA",
      county: "Los Angeles",
      status: "full",
    }),
    [baseball],
    new Date("2026-12-27T15:00:00Z"),
  );
  assert.equal(pickupForm.ok, true);
  if (pickupForm.ok) assert.equal(pickupForm.value.pickupEvent, PICKUP_EVENT);
});

test("landing query preselects Cooperstown Pickup and keeps ref=michael-cooperstown", () => {
  assert.equal(listingFromSearch("?pickup=cooperstown-july14&ref=michael-cooperstown"), PICKUP_EVENT);
  assert.equal(listingFromSearch("?ref=michael-cooperstown"), PICKUP_EVENT);
  assert.equal(pickupListingFromSearch({ pickup: "cooperstown-july14" }), true);
  assert.equal(pickupSignupFromSearch({ ref: "michael-cooperstown" }), true);
  assert.equal(pickupSignupFromSearch({ ref: "pg" }), false);
  assert.equal(pickupSignupHref(), PICKUP_SIGNUP_PATH);
  assert.equal(normalizeSignupSource(PICKUP_REF), "michael-cooperstown");
  assert.match(read("src/app/(private)/sign-up/[[...sign-up]]/page.tsx"), /listingFromSearch/);
  assert.match(read("src/components/parent-draft-screen1.tsx"), /PICKUP_LISTING_LABEL/);
  assert.match(read("src/components/parent-draft-screen1.tsx"), /PickupScreen1Fields/);
  assert.match(read("src/components/parent-signup-flow.tsx"), /withPickupSignupDefaults/);
  assert.match(read("src/app/(private)/sign-up/listed/page.tsx"), /birth year, extra positions, skill level/);
});

test("pickup coach invite lets a California coach apply and regular apply stays locked", () => {
  const ca = form({
    fullName: "Michael Wraa",
    teamName: "Dreaming Dawgs",
    agesCoached: "12U",
    state: "CA",
    county: "Los Angeles",
    eligibility: "on",
    safetyRules: "on",
    proofUrl: "https://example.com/team",
  });
  const locked = parseSlimCoachApplication(ca);
  assert.match(locked.fieldErrors.state ?? "", /coming soon|Indiana|Illinois|Ohio/);
  const invited = parseSlimCoachApplication(ca, "", { pickupCoach: true });
  assert.equal(invited.fieldErrors.state, undefined);
  assert.equal(invited.fieldErrors.county, undefined);
  assert.equal(PICKUP_COACH_APPLY_PATH, "/coach/apply?pickup=michael");
  const accounts = read("src/lib/accounts.ts");
  assert.match(accounts, /pickupCoach/);
  assert.match(accounts, /status: "pending"/);
  assert.doesNotMatch(accounts, /status: "approved"/);
  assert.match(read("src/app/(private)/admin/page.tsx"), /Pickup coach/);
});

test("live pickup spots default to 10 and subtract filled spots", () => {
  assert.equal(pickupSpotsLeft(null), PICKUP_SPOTS);
  assert.equal(pickupSpotsLeft({ playersNeeded: 10, spotsFilled: 0 }), 10);
  assert.equal(pickupSpotsLeft({ playersNeeded: 10, spotsFilled: 3 }), 7);
  assert.equal(pickupSpotsCopy(10), "10 spots left");
  assert.equal(pickupSpotsCopy(1), "1 spot left");
  const landing = read("src/app/(public)/pickup/cooperstown-july14/page.tsx");
  assert.match(landing, /livePickupSpotsLeft/);
  assert.match(landing, /Michael Wraa \/ The Dreaming Dawgs|PICKUP_TEAM_CREDIT/);
  assert.match(landing, /never shows a player name, photo, email, or phone/);
  assert.doesNotMatch(landing, /player name:/i);
});

test("board core count excludes pickup Needs and pickup cards get a badge", () => {
  const board = read("src/lib/board.ts");
  assert.match(board, /function coreNeedOnly/);
  assert.match(board, /coreNeedOnly\(\)/);
  assert.match(read("src/components/night-need-card.tsx"), /PICKUP_BADGE/);
  assert.match(read("src/app/(private)/board/page.tsx"), /!post\.pickupEvent/);
  assert.match(read("src/app/(private)/board/page.tsx"), /!need\.pickupEvent/);
});

test("pickup alerts stay privacy-safe and parents are notified in-app only", () => {
  const copy = pickupAlertCopy({
    ageGroup: "12U",
    positions: ["Pitcher"],
    skillLevels: ["Major"],
    county: "Los Angeles",
    state: "CA",
    playerLink: "https://player-pool.net/players/abc",
    unsubscribeUrl: "https://player-pool.net/unsubscribe/token",
  });
  assert.match(copy.subject, /Cooperstown Pickup/);
  assert.doesNotMatch(copy.text, /@/);
  assert.doesNotMatch(copy.text, /\d{3}[-.\s]\d{3}[-.\s]\d{4}/);
  assert.match(copy.text, /message the family through Player Pool/);
  assert.equal(pickupFitsPlayer({ ageGroup: "12U", pickupEvent: PICKUP_EVENT }), true);
  assert.equal(pickupFitsPlayer({ ageGroup: "11U", pickupEvent: PICKUP_EVENT }), false);
  assert.match(read("src/app/(private)/sign-up/actions.ts"), /notifyPickupCoachOfListing/);
  assert.match(read("src/app/(private)/parent/player/actions.ts"), /notifyPickupCoachOfListing/);
  assert.match(read("src/lib/pickup-alert.ts"), /No child's name or parent contact/);
});

test("admin counts, migration, and legal pages cover Cooperstown Pickup", () => {
  assert.match(read("src/lib/cooperstown-pickup-store.ts"), /signupStarts/);
  assert.match(read("src/lib/cooperstown-pickup-store.ts"), /publishedListings/);
  assert.match(read("src/app/(private)/admin/page.tsx"), /Cooperstown Pickup/);
  assert.match(read("src/app/(private)/admin/funnel/page.tsx"), /Published pickup listings/);
  assert.match(read("drizzle/0032_cooperstown_pickup.sql"), /pickup_coach/);
  assert.match(read("scripts/apply-release-migrations.mjs"), /0032_cooperstown_pickup/);
  const privacy = read("src/content/legal/privacy.md");
  const terms = read("src/content/legal/terms.md");
  assert.equal(LEGAL_VERSION, "2026-12-30");
  assert.match(privacy, /Cooperstown Pickup/);
  assert.match(privacy, /ref=michael-cooperstown/);
  assert.match(privacy, /Danville, IN 46122/);
  assert.match(terms, /Cooperstown Pickup/);
  assert.match(terms, /ref=michael-cooperstown/);
  assert.match(terms, /\*\*Effective December 24, 2026\*\*/);
  assert.match(terms, /\[DMCA AGENT PHONE\]/);
  assert.match(privacy, /has not been reviewed by a lawyer/);
  assert.equal(isMetaPixelMarketingPath(PICKUP_LANDING_PATH), false);
});
