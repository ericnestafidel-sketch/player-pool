import type { ReactNode } from "react";
import { formatNeedDay, formatNeedRange, needSkillLevelLabels, type NeedState } from "@/lib/board-rules";
import { BOARD_STATE_NAMES, isBoardState } from "@/lib/counties";
import { formatLocation } from "@/lib/location";
import { formatPosition } from "@/lib/positions";
import { PICKUP_BADGE, isPickupEvent } from "@/lib/cooperstown-pickup";

/**
 * One Coach Needs Board card in the night-game layout. County and state only: this component has no
 * slot for a team, coach, town, or contact field.
 */
export function playersNeededBadge(total: number): string {
  const count = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  return count === 1 ? "1 PLAYER NEEDED" : count + " PLAYERS NEEDED";
}

export function needPlaceLabel(county: string | null, state: string): string {
  const name = county?.trim() ?? "";
  if (name) return formatLocation(name, state);
  if (isBoardState(state)) return BOARD_STATE_NAMES[state];
  return state;
}

type ChipTone = "plain" | "red" | "muted";

function ChipList({ chips }: { chips: { label: string; tone: ChipTone }[] }) {
  if (chips.length === 0) return null;
  return (
    <ul className="chips" aria-label="Positions, level, and season">
      {chips.map((chip, index) => (
        <li className={chip.tone === "plain" ? "chip" : "chip " + chip.tone} key={chip.tone + "-" + chip.label + "-" + index}>
          {chip.label}
        </li>
      ))}
    </ul>
  );
}

export function NightNeedCard({
  ageGroup,
  positions,
  skillLevels,
  county,
  state,
  season,
  eventName,
  startsOn,
  endsOn,
  closesOn,
  playersNeeded,
  pickupEvent,
  note,
  needState = "open",
  mine = false,
  heading = "h2",
  actions,
}: {
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  county: string | null;
  state: string;
  season?: string | null;
  eventName?: string | null;
  startsOn: string;
  endsOn: string;
  closesOn?: string | null;
  playersNeeded: number;
  pickupEvent?: string | null;
  note?: string | null;
  needState?: NeedState;
  mine?: boolean;
  heading?: "h2" | "h3";
  actions?: ReactNode;
}) {
  const inactive = needState !== "open";
  const place = needPlaceLabel(county, state);
  const Title = heading === "h3" ? "h3" : "h2";
  const trimmedNote = note?.trim() ?? "";
  const event = eventName?.trim() ?? "";
  const chips: { label: string; tone: ChipTone }[] = [];
  if (needState === "filled") chips.push({ label: "Filled", tone: "muted" });
  if (needState === "closed") chips.push({ label: "Closed", tone: "muted" });
  for (const position of positions) chips.push({ label: formatPosition(position), tone: "plain" });
  for (const label of needSkillLevelLabels(skillLevels)) chips.push({ label, tone: "red" });
  if (season) chips.push({ label: season, tone: "plain" });
  if (event) chips.push({ label: event, tone: "plain" });
  if (startsOn && endsOn) chips.push({ label: formatNeedRange(startsOn, endsOn), tone: "plain" });
  if (closesOn) chips.push({ label: "Closes " + formatNeedDay(closesOn), tone: "plain" });

  return (
    <article className={inactive ? "c-card is-inactive" : "c-card"}>
      <div className="c-card-body">
        <Title className="a-age">
          <b>{ageGroup}</b>
          <small>AGE GROUP</small>
        </Title>
        <div className="c-card-main">
          <div className="c-row">
            <span className="c-badge">{playersNeededBadge(playersNeeded)}</span>
            {isPickupEvent(pickupEvent) ? <span className="pickup-badge">{PICKUP_BADGE}</span> : null}
            <strong className="c-loc">{place}</strong>
          </div>
          <ChipList chips={chips} />
          {trimmedNote ? <p className="need-note">{trimmedNote}</p> : null}
          {mine ? <p className="night-mine">Your post</p> : null}
          {actions ? <div className="night-actions">{actions}</div> : null}
        </div>
      </div>
    </article>
  );
}
