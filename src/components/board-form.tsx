"use client";

import { useActionState, useState } from "react";
import { createBoardPost, updateBoardPost } from "@/app/(private)/board/actions";
import { boardCloseWarning } from "@/lib/board-rules";
import { BASEBALL_LEVELS, BASEBALL_POSITIONS, boardAgeOptions, isLegacyBoardAge } from "@/lib/coach-options";
import { formatPositionOption } from "@/lib/positions";
import { BOARD_STATES, BOARD_STATE_NAMES, countiesForState } from "@/lib/counties";

export type KeptNeed = {
  teamName: string;
  ageGroup: string;
  positions: string[];
  skillLevels: string[];
  state: string;
  county: string;
  eventName: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
  playersNeeded: string;
  notes: string;
  neededBy: string;
  fillIn: boolean;
};

export type BoardFormState = {
  fieldErrors: Record<string, string>;
  error?: string;
  values?: KeptNeed;
  revision?: number;
};

export function BoardForm({
  action,
  post,
}: {
  action: "create" | "edit";
  post?: {
    id: string;
    teamName: string;
    ageGroup: string;
    positions: string[];
    skillLevels: string[];
    state: string;
    county: string;
    eventName: string | null;
    startsOn: string;
    endsOn: string;
    playersNeeded: number;
    closesOn: string;
    notes: string | null;
    neededBy: string | null;
    fillIn: boolean;
  };
}) {
  const [state, formAction, pending] = useActionState<BoardFormState, FormData>(
    action === "create" ? createBoardPost : updateBoardPost,
    { fieldErrors: {} },
  );
  return (
    <BoardFields
      key={state.revision ?? post?.id ?? "new"}
      state={state}
      formAction={formAction}
      pending={pending}
      action={action}
      post={post}
      values={state.values}
    />
  );
}

function BoardFields({
  state,
  formAction,
  pending,
  action,
  post,
  values,
}: {
  state: BoardFormState;
  formAction: (formData: FormData) => void;
  pending: boolean;
  action: "create" | "edit";
  post?: {
    id: string;
    teamName: string;
    ageGroup: string;
    positions: string[];
    skillLevels: string[];
    state: string;
    county: string;
    eventName: string | null;
    startsOn: string;
    endsOn: string;
    playersNeeded: number;
    closesOn: string;
    notes: string | null;
    neededBy: string | null;
    fillIn: boolean;
  };
  values?: KeptNeed;
}) {
  const [startsOn, setStartsOn] = useState(values?.startsOn ?? post?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(values?.endsOn ?? post?.endsOn ?? "");
  const [closesOn, setClosesOn] = useState(values?.closesOn ?? post?.closesOn ?? "");
  const [stateCode, setStateCode] = useState(values?.state ?? post?.state ?? "");
  const [county, setCounty] = useState(values?.county ?? post?.county ?? "");
  const positions = values?.positions ?? post?.positions ?? [];
  const skillLevels = values?.skillLevels ?? post?.skillLevels ?? [];
  const countyOptions = countiesForState(stateCode);
  const countyValue = countyOptions.find(
    (name) => name.toLowerCase() === county.trim().toLowerCase().replace(/\s+(county|co\.?)$/, ""),
  );
  const closeWarning = boardCloseWarning(startsOn, closesOn);
  const endBeforeStart = Boolean(startsOn && endsOn && endsOn < startsOn);
  const fieldError = (name: string) =>
    state.fieldErrors[name] ? (
      <p className="field-error" id={name + "-error"}>
        {state.fieldErrors[name]}
      </p>
    ) : null;
  return (
    <form action={formAction} className="section-card">
      {state.error ? <p className="field-error">{state.error}</p> : null}
      {Object.keys(state.fieldErrors).length ? (
        <p className="field-error">That could not be saved. Fix the fields marked below.</p>
      ) : null}
      {post ? <input type="hidden" name="postId" value={post.id} /> : null}
      <label htmlFor="teamName">Team name</label>
      <input id="teamName" name="teamName" required defaultValue={values?.teamName ?? post?.teamName ?? ""} />
      {fieldError("teamName")}
      <label htmlFor="ageGroup">Age group</label>
      <select id="ageGroup" name="ageGroup" required defaultValue={values?.ageGroup ?? post?.ageGroup ?? ""}>
        <option value="">Choose</option>
        {boardAgeOptions(post?.ageGroup).map((age) => (
          <option key={age}>{age}</option>
        ))}
      </select>
      {fieldError("ageGroup")}
      {isLegacyBoardAge(post?.ageGroup) ? (
        <p className="meta">
          This post uses an older age label ({post?.ageGroup}). You can keep it, or pick a specific age from 8U to 17U.
        </p>
      ) : null}
      <fieldset>
        <legend>Positions needed</legend>
        {BASEBALL_POSITIONS.map((position) => (
          <label className="check" key={position}>
            <input
              type="checkbox"
              name="positions"
              value={position}
              defaultChecked={positions.includes(position)}
            />
            <span>{formatPositionOption(position)}</span>
          </label>
        ))}
      </fieldset>
      {fieldError("positions")}
      <fieldset>
        <legend>USSSA skill level (optional, up to two)</legend>
        {BASEBALL_LEVELS.map((level) => (
          <label className="check" key={level}>
            <input
              type="checkbox"
              name="skillLevels"
              value={level}
              defaultChecked={skillLevels.includes(level)}
            />
            <span>{level}</span>
          </label>
        ))}
      </fieldset>
      <p className="meta">Optional. Leave unchecked if this Need is not limited to a USSSA level.</p>
      {fieldError("skillLevels")}
      <p className="meta">Needs are for Indiana, Illinois, and Ohio. Location is county only.</p>
      <label htmlFor="state">State</label>
      <select
        id="state"
        name="state"
        required
        value={stateCode}
        onChange={(event) => {
          setStateCode(event.target.value);
          setCounty("");
        }}
      >
        <option value="">Choose</option>
        {BOARD_STATES.map((code) => (
          <option key={code} value={code}>
            {BOARD_STATE_NAMES[code]}
          </option>
        ))}
      </select>
      {fieldError("state")}
      <label htmlFor="county">County</label>
      <select
        id="county"
        name="county"
        required
        disabled={!stateCode}
        value={countyValue ?? ""}
        onChange={(event) => setCounty(event.target.value)}
      >
        <option value="">{stateCode ? "Choose a county" : "Choose a state first"}</option>
        {countyOptions.map((name) => (
          <option key={name} value={name}>
            {name} County
          </option>
        ))}
      </select>
      {fieldError("county")}
      {post && county && !countyValue ? (
        <p className="meta">The county saved on this post is not on the list. Choose a county to save changes.</p>
      ) : null}
      <label htmlFor="eventName">Tournament or tryout name (optional, no town or city name)</label>
      <input id="eventName" name="eventName" maxLength={80} defaultValue={values?.eventName ?? post?.eventName ?? ""} />
      {fieldError("eventName")}
      <label htmlFor="startsOn">Event start</label>
      <input
        id="startsOn"
        name="startsOn"
        type="date"
        required
        value={startsOn}
        onChange={(event) => setStartsOn(event.target.value)}
        aria-invalid={state.fieldErrors.startsOn ? true : undefined}
        aria-describedby={state.fieldErrors.startsOn ? "startsOn-error" : undefined}
      />
      {fieldError("startsOn")}
      <label htmlFor="endsOn">Event end</label>
      <input
        id="endsOn"
        name="endsOn"
        type="date"
        required
        min={startsOn || undefined}
        value={endsOn}
        onChange={(event) => setEndsOn(event.target.value)}
        aria-invalid={state.fieldErrors.endsOn || endBeforeStart ? true : undefined}
        aria-describedby={state.fieldErrors.endsOn ? "endsOn-error" : undefined}
      />
      {fieldError("endsOn")}
      {!state.fieldErrors.endsOn && endBeforeStart ? (
        <p className="field-error">The end date cannot be before the start date.</p>
      ) : null}
      <label htmlFor="playersNeeded">Players needed</label>
      <input
        id="playersNeeded"
        name="playersNeeded"
        type="number"
        required
        min={1}
        max={99}
        step={1}
        defaultValue={values?.playersNeeded ?? post?.playersNeeded ?? 1}
      />
      {fieldError("playersNeeded")}
      <label htmlFor="closesOn">Close date</label>
      <input
        id="closesOn"
        name="closesOn"
        type="date"
        max={endsOn || undefined}
        value={closesOn}
        onChange={(event) => setClosesOn(event.target.value)}
        aria-invalid={state.fieldErrors.closesOn ? true : undefined}
        aria-describedby="closesOn-hint"
      />
      {fieldError("closesOn")}
      {closeWarning ? (
        <p className="field-warning" id="closesOn-warning" role="status">
          {closeWarning}
        </p>
      ) : null}
      <p className="meta" id="closesOn-hint">
        Leave the close date blank to use the day before the event starts. It cannot be after the end date.
        The need drops off the board after the close date or the end date.
      </p>
      <label htmlFor="neededBy">Needed by (optional)</label>
      <input
        id="neededBy"
        name="neededBy"
        type="date"
        defaultValue={values?.neededBy ?? post?.neededBy ?? ""}
        aria-invalid={state.fieldErrors.neededBy ? true : undefined}
        aria-describedby={state.fieldErrors.neededBy ? "neededBy-error" : "neededBy-hint"}
      />
      {fieldError("neededBy")}
      <p className="meta" id="neededBy-hint">
        Optional. The date you need players by, if it is sooner than the event.
      </p>
      <label className="check">
        <input
          type="checkbox"
          name="fillIn"
          value="on"
          defaultChecked={values?.fillIn ?? post?.fillIn ?? false}
        />
        <span>Fill-in / guest weekend</span>
      </label>
      <label htmlFor="notes">Notes</label>
      <textarea id="notes" name="notes" rows={4} maxLength={500} defaultValue={values?.notes ?? post?.notes ?? ""} />
      {fieldError("notes")}
      <p className="meta">
        Optional. No town or city name, school, email, phone number, or link. Use the county only. Parents
        message you in Player Pool.
      </p>
      <button className="btn gold" type="submit" disabled={pending}>
        {pending ? "Saving…" : action === "create" ? "Post" : "Save"}
      </button>
    </form>
  );
}
