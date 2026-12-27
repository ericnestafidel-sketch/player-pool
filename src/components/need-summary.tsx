import {
  boardNeedChips,
  boardNeedFacts,
  boardNeedTitle,
  type NeedState,
} from "@/lib/board-rules";
import { PICKUP_BADGE, isPickupEvent } from "@/lib/cooperstown-pickup";

export type NeedSummaryData = {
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
  needState: NeedState;
  pickupEvent?: string | null;
};

/** Title text for a Need. Card and detail page both use this one helper. */
export function needTitle(need: NeedSummaryData): string {
  return boardNeedTitle(need);
}

const STATE_LABEL: Record<NeedState, string> = { open: "", filled: "Filled", closed: "Closed" };

/** Chips and fact lines shared by the list card and the detail page. No team, coach, or contact details. */
export function NeedSummary({ need }: { need: NeedSummaryData }) {
  const chips = boardNeedChips(need);
  const facts = boardNeedFacts(need);
  return (
    <>
      {isPickupEvent(need.pickupEvent) ? <p className="pickup-badge">{PICKUP_BADGE}</p> : null}
      <ul className="need-chips" aria-label="Level and location">
        {STATE_LABEL[need.needState] ? (
          <li className="need-chip need-chip-state">{STATE_LABEL[need.needState]}</li>
        ) : null}
        {chips.map((chip) => (
          <li className="need-chip" key={chip}>
            {chip}
          </li>
        ))}
      </ul>
      <ul className="need-facts">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </>
  );
}
