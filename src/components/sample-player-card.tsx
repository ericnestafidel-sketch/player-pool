import { PlayerCard } from "@/components/player-card";
import type { WeekendMark } from "@/lib/player-rules";
import type { PublicPlayer } from "@/lib/safety";

/**
 * Fictional card only. Player #234 is the site's standing example, not a listed child.
 * Fields match the listed-by-number card coaches see: number, age group, USSSA level, county and
 * state, positions, and availability. No name, town, school, email, or phone.
 */
const SAMPLE_PLAYER: PublicPlayer = {
  id: "sample-profile",
  label: "Player #234",
  sport: "Baseball",
  birthYear: 2014,
  ageGroup: "12U",
  positions: ["Pitcher", "Shortstop"],
  skillLevels: ["AA"],
  state: "IN",
  county: "Hamilton",
  status: "pickup",
  lookingFor: null,
  travelMiles: null,
  note: null,
  paused: false,
  adminTest: false,
  seasonLabel: "Spring 2027",
};

const SAMPLE_WEEKENDS: WeekendMark[] = [
  { weekendStart: "2027-03-06", state: "avail" },
  { weekendStart: "2027-03-13", state: "avail" },
  { weekendStart: "2027-03-20", state: "busy" },
];

export function SamplePlayerCard() {
  return (
    <aside className="sample-player" aria-label="Sample profile">
      <div className="sample-head">
        <p className="sample-flag">Sample profile</p>
        <p className="sample-note">What coaches see. Not a real player.</p>
      </div>
      <PlayerCard player={SAMPLE_PLAYER} weekends={SAMPLE_WEEKENDS} />
    </aside>
  );
}
