"use client";

import Link from "next/link";
import { HeardAboutSelect } from "@/components/heard-about-select";
import { UtmHiddenFields } from "@/components/utm-hidden-fields";
import { useActionState, useState, type Dispatch, type SetStateAction } from "react";
import { saveListingDraft, savePlayer, type PlayerFormState } from "@/app/(private)/parent/player/actions";
import {
  extractBirthYear,
  formatWeekend,
  skillLevelLabel,
  type PlayerDraft,
  type SportConfig,
} from "@/lib/player-rules";
import { playerAgeOptions } from "@/lib/coach-options";
import { formatPositionOption } from "@/lib/positions";
import { PLAYER_STATUS_LABEL } from "@/lib/safety";
import { LISTED_BY_NUMBER, VIDEO_IDENTIFY_WARNING } from "@/lib/safety-copy";
import { BOARD_STATES, BOARD_STATE_NAMES, countiesForState, countyOptionLabel } from "@/lib/counties";
import {
  PICKUP_EVENT,
  PICKUP_LISTING_LABEL,
  PICKUP_LISTING_REGULAR,
  normalizePickupListing,
} from "@/lib/cooperstown-pickup";
import { US_STATES } from "@/lib/states";

const initialState: PlayerFormState = { fieldErrors: {} };

type PlayerFormFieldsProps = {
  sports: SportConfig[];
  weekends: string[];
  draft: PlayerDraft;
  label?: string;
  needsAgreement?: boolean;
  askHeardAbout?: boolean;
  /** When editing, the age saved on the listing. An older age such as 18U stays selectable. */
  savedAgeGroup?: string | null;
  state: PlayerFormState;
  action: (formData: FormData) => void;
  pending: boolean;
};

export function PlayerForm({
  sports,
  weekends,
  draft,
  label,
  needsAgreement = false,
  askHeardAbout = false,
  savedAgeGroup = null,
}: {
  sports: SportConfig[];
  weekends: string[];
  draft: PlayerDraft;
  label?: string;
  needsAgreement?: boolean;
  askHeardAbout?: boolean;
  savedAgeGroup?: string | null;
}) {
  const [state, action, pending] = useActionState(savePlayer, initialState);
  const values = state.draft ?? draft;
  return (
    <PlayerFormFields
      key={state.revision ?? "initial"}
      sports={sports}
      weekends={weekends}
      draft={values}
      label={label}
      needsAgreement={needsAgreement}
      askHeardAbout={askHeardAbout}
      savedAgeGroup={savedAgeGroup}
      state={state}
      action={action}
      pending={pending}
    />
  );
}

function PlayerFormFields({
  sports,
  weekends,
  draft,
  label,
  askHeardAbout = false,
  savedAgeGroup = null,
  state,
  action,
  pending,
}: PlayerFormFieldsProps) {
  const [sportSlug, setSportSlug] = useState(draft.sport);
  const [ageGroup, setAgeGroup] = useState(draft.ageGroup);
  const [skillLevel, setSkillLevel] = useState(draft.skillLevels[0] ?? "");
  const [skillLevel2, setSkillLevel2] = useState(draft.skillLevels[1] ?? "");
  const [positions, setPositions] = useState(draft.positions);
  const [stats, setStats] = useState(draft.stats);
  const [highlights, setHighlights] = useState(draft.highlights);
  const [birthYear, setBirthYear] = useState(draft.birthYear);
  const [listing, setListing] = useState(normalizePickupListing(draft.pickupEvent));
  const [stateCode, setStateCode] = useState(draft.state);
  const [county, setCounty] = useState(draft.county);
  const pickup = listing === PICKUP_EVENT;
  const stateChoices = pickup ? US_STATES : BOARD_STATES;
  const countyOptions = countiesForState(stateCode);
  const sport = sports.find((item) => item.slug === sportSlug) ?? sports[0];
  const ageChoices = playerAgeOptions(draft.playerId ? savedAgeGroup : null);
  const ageValue = ageChoices.includes(ageGroup) ? ageGroup : "";
  const levelValue = sport?.levelLabels.includes(skillLevel) ? skillLevel : "";
  const levelValue2 =
    sport?.levelLabels.includes(skillLevel2) && skillLevel2 !== levelValue ? skillLevel2 : "";
  if (!sport) return <p className="field-error">Sport list is not available.</p>;

  function chooseSport(next: string) {
    setSportSlug(next);
    setAgeGroup("");
    setSkillLevel("");
    setSkillLevel2("");
    setPositions([]);
  }

  return (
    <form action={action} autoComplete="off">
      <UtmHiddenFields />
      {draft.playerId ? <input type="hidden" name="playerId" value={draft.playerId} /> : null}
      {state.error ? <p className="field-error">{state.error}</p> : null}
      {state.ok ? (
        <p className="meta">
          Saved. Approved coaches see {label ?? "this player"} with state and county only.
        </p>
      ) : null}

      <section className="section-card">
        <h3>Player</h3>
        <label htmlFor="sport">Sport</label>
        <select
          id="sport"
          name="sport"
          value={sport.slug}
          onChange={(event) => chooseSport(event.target.value)}
        >
          {sports.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.label}
            </option>
          ))}
        </select>
        <FieldError id="sport-error" message={state.fieldErrors.sport} />

        <label htmlFor="birthYear">Birth year</label>
        <input
          id="birthYear"
          name="birthYear"
          inputMode="numeric"
          autoComplete="off"
          required={Boolean(draft.birthYear) || !draft.playerId}
          maxLength={4}
          placeholder="e.g. 2016"
          value={birthYear}
          aria-describedby={
            state.fieldErrors.birthYear ? "birthYear-hint birthYear-error" : "birthYear-hint"
          }
          onChange={(event) => setBirthYear(event.target.value)}
          onPaste={(event) => {
            const year = extractBirthYear(event.clipboardData.getData("text"));
            if (year == null) return;
            event.preventDefault();
            setBirthYear(String(year));
          }}
        />
        <p className="meta" id="birthYear-hint">
          Year only, not full birthday.
        </p>
        <FieldError id="birthYear-error" message={state.fieldErrors.birthYear} />

        <label htmlFor="ageGroup">Age group</label>
        <select
          id="ageGroup"
          name="ageGroup"
          required
          value={ageValue}
          onChange={(event) => setAgeGroup(event.target.value)}
        >
          <option value="">Choose an age group</option>
          {ageChoices.map((age) => (
            <option key={age} value={age}>
              {age}
            </option>
          ))}
        </select>
        <FieldError id="ageGroup-error" message={state.fieldErrors.ageGroup} />

        <fieldset className="field">
          <legend>Positions</legend>
          <div className="check-grid">
            {sport.positionLabels.map((position) => (
              <label key={position}>
                <input
                  type="checkbox"
                  name="positions"
                  value={position}
                  checked={positions.includes(position)}
                  onChange={(event) => {
                    setPositions((current) =>
                      event.target.checked
                        ? [...current, position]
                        : current.filter((item) => item !== position),
                    );
                  }}
                />
                <span>{formatPositionOption(position)}</span>
              </label>
            ))}
          </div>
          <FieldError id="positions-error" message={state.fieldErrors.positions} />
        </fieldset>

        <label htmlFor="skillLevel">{skillLevelLabel(sport)}</label>
        <p className="meta" id="skillLevel-hint">
          Choose one or two. At least one is required.
        </p>
        <select
          id="skillLevel"
          name="skillLevel"
          required
          value={levelValue}
          aria-describedby={state.fieldErrors.skillLevel ? "skillLevel-error" : "skillLevel-hint"}
          onChange={(event) => {
            const next = event.target.value;
            setSkillLevel(next);
            if (next && next === skillLevel2) setSkillLevel2("");
          }}
        >
          <option value="">Choose a level</option>
          {sport.levelLabels.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
        <label htmlFor="skillLevel2">Second {skillLevelLabel(sport)} (optional)</label>
        <select
          id="skillLevel2"
          name="skillLevel2"
          value={levelValue2}
          aria-describedby={state.fieldErrors.skillLevel ? "skillLevel-error" : undefined}
          onChange={(event) => setSkillLevel2(event.target.value)}
        >
          <option value="">No second level</option>
          {sport.levelLabels.map((level) => (
            <option key={level} value={level} disabled={level === levelValue}>
              {level}
            </option>
          ))}
        </select>
        <FieldError id="skillLevel-error" message={state.fieldErrors.skillLevel} />

        <label htmlFor="status">Looking for a team</label>
        <select id="status" name="status" required defaultValue={draft.status}>
          <option value="">Choose one</option>
          <option value="full">{PLAYER_STATUS_LABEL.full}</option>
          <option value="pickup">{PLAYER_STATUS_LABEL.pickup}</option>
          <option value="not">{PLAYER_STATUS_LABEL.not}</option>
        </select>
        <FieldError id="status-error" message={state.fieldErrors.status} />

        <label htmlFor="travelMiles">Travel miles for a weekend (optional)</label>
        <input
          id="travelMiles"
          name="travelMiles"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={draft.travelMiles}
        />
        <FieldError id="travelMiles-error" message={state.fieldErrors.travelMiles} />

        <label htmlFor="note">Short note for coaches</label>
        <textarea
          id="note"
          name="note"
          maxLength={280}
          rows={3}
          defaultValue={draft.note}
          placeholder="Pitching and infield. No name, school, town, or contact info."
        />
        <p className="meta">No name, jersey, school, town, address, email, or phone.</p>
        <FieldError id="note-error" message={state.fieldErrors.note} />
      </section>

      <section className="section-card">
        <h3>Location</h3>
        <label htmlFor="pickupEvent">Listing</label>
        <select
          id="pickupEvent"
          name="pickupEvent"
          value={listing || PICKUP_LISTING_REGULAR}
          onChange={(event) => {
            const next = normalizePickupListing(event.target.value);
            setListing(next);
            if (!next && stateCode && !(BOARD_STATES as readonly string[]).includes(stateCode)) {
              setStateCode("");
              setCounty("");
            }
          }}
        >
          <option value={PICKUP_LISTING_REGULAR}>Regular Player Pool listing</option>
          <option value={PICKUP_EVENT}>{PICKUP_LISTING_LABEL}</option>
        </select>
        <p className="meta">
          {pickup
            ? "Cooperstown Pickup listings can use any U.S. state and county. County only — not a town or street."
            : "Launching in Indiana, Illinois, and Ohio. Enter the county name only — not a town or street."}
        </p>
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
          <option value="">Choose a state</option>
          {stateChoices.map((code) => (
            <option key={code} value={code}>
              {pickup ? code : BOARD_STATE_NAMES[code as keyof typeof BOARD_STATE_NAMES] ?? code}
            </option>
          ))}
        </select>
        <FieldError id="state-error" message={state.fieldErrors.state} />
        <label htmlFor="county">County</label>
        {pickup ? (
          <select
            id="county"
            name="county"
            required
            disabled={!stateCode}
            value={county}
            onChange={(event) => setCounty(event.target.value)}
          >
            <option value="">{stateCode ? "Choose a county" : "Choose a state first"}</option>
            {countyOptions.map((name) => (
              <option key={name} value={name}>
                {countyOptionLabel(name)}
              </option>
            ))}
          </select>
        ) : (
          <input
            id="county"
            name="county"
            required
            autoComplete="off"
            maxLength={60}
            value={county}
            onChange={(event) => setCounty(event.target.value)}
            placeholder="County name"
          />
        )}
        <FieldError id="county-error" message={state.fieldErrors.county} />
      </section>

      <section className="section-card">
        <h3>Stats</h3>
        <p className="meta">Optional. Add the numbers you want coaches to see. Names stay generic.</p>
        {stats.map((stat, index) => (
          <div className="stat-row" key={stat.lockedName ? stat.name : `custom-${index}`}>
            {stat.lockedName ? (
              <>
                <input type="hidden" name="statName" value={stat.name} />
                <span className="stat-label">{stat.name}</span>
              </>
            ) : (
              <input
                name="statName"
                value={stat.name}
                maxLength={40}
                autoComplete="off"
                aria-label="Stat name"
                placeholder="Stat name"
                onChange={(event) => updateStat(setStats, index, "name", event.target.value)}
              />
            )}
            <input
              name="statValue"
              value={stat.value}
              maxLength={40}
              autoComplete="off"
              aria-label={stat.lockedName ? stat.name : "Stat value"}
              placeholder="Value"
              onChange={(event) => updateStat(setStats, index, "value", event.target.value)}
            />
          </div>
        ))}
        <FieldError id="stats-error" message={state.fieldErrors.stats} />
        {stats.length < 12 ? (
          <button
            className="btn btn-outline btn-sm"
            type="button"
            onClick={() =>
              setStats((current) => [...current, { name: "", value: "", lockedName: false }])
            }
          >
            Add a stat
          </button>
        ) : null}
      </section>

      <section className="section-card">
        <h3>Highlights</h3>
        <div className="hint">
          {VIDEO_IDENTIFY_WARNING} Paste an unlisted YouTube or Hudl link. A public link can be
          opened by anyone who has the URL. Leave the player&apos;s name, jersey number, and school out of
          the title and out of the video. By adding a link, you confirm you have the right to share
          the recording, including the player&apos;s likeness. A link added in the last 90 days shows
          coaches a 90-day highlight badge.
        </div>
        {highlights.map((highlight, index) => (
          <div className="highlight-row" key={`highlight-${index}`}>
            <input
              name="highlightUrl"
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://youtu.be/…"
              aria-label={`Highlight link ${index + 1}`}
              value={highlight.url}
              onChange={(event) => updateHighlight(setHighlights, index, "url", event.target.value)}
            />
            <input
              name="highlightTitle"
              autoComplete="off"
              maxLength={80}
              placeholder="Title without a name"
              aria-label={`Highlight title ${index + 1}`}
              value={highlight.title}
              onChange={(event) => updateHighlight(setHighlights, index, "title", event.target.value)}
            />
            {highlights.length > 1 ? (
              <button
                className="btn btn-muted btn-sm"
                type="button"
                onClick={() =>
                  setHighlights((current) => current.filter((_, item) => item !== index))
                }
              >
                Remove
              </button>
            ) : null}
          </div>
        ))}
        <FieldError id="highlights-error" message={state.fieldErrors.highlights} />
        {highlights.length < 5 ? (
          <button
            className="btn btn-outline btn-sm"
            type="button"
            onClick={() => setHighlights((current) => [...current, { url: "", title: "" }])}
          >
            Add a highlight link
          </button>
        ) : null}
      </section>

      <section className="section-card">
        <h3>Weekend availability</h3>
        <p className="wk-legend">
          <span>
            <i className="ga" /> Available
          </span>
          <span>
            <i className="gb" /> Busy
          </span>
        </p>
        <p className="meta">
          Available weekends show up when a coach filters by that Saturday. Busy weekends do not. Not
          set leaves the weekend off the filter.
        </p>
        {weekends.map((iso) => {
          const current = draft.availability[iso] ?? "";
          return (
            <fieldset className="weekend-row" key={iso}>
              <legend>{formatWeekend(iso)}</legend>
              <div className="picks">
                <label>
                  <input
                    type="radio"
                    name={`weekend:${iso}`}
                    value=""
                    defaultChecked={current === ""}
                  />
                  Not set
                </label>
                <label>
                  <input
                    type="radio"
                    name={`weekend:${iso}`}
                    value="avail"
                    defaultChecked={current === "avail"}
                  />
                  Available
                </label>
                <label>
                  <input
                    type="radio"
                    name={`weekend:${iso}`}
                    value="busy"
                    defaultChecked={current === "busy"}
                  />
                  Busy
                </label>
              </div>
            </fieldset>
          );
        })}
        <FieldError id="weekends-error" message={state.fieldErrors.weekends} />
      </section>

      <p className="meta">{LISTED_BY_NUMBER}</p>
      <label className="check">
        <input name="guardian" type="checkbox" required defaultChecked={state.guardianAgreed} />
        <span>
          I am 18 or older and this player&apos;s parent or legal guardian. I consent to Player
          Pool collecting, storing, and showing approved coaches the player information listed in
          the Privacy Policy (including birth year, county and state, stats, notes, and
          highlight-video links), and I agree to the{" "}
          <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
        </span>
      </label>
      <FieldError id="guardian-error" message={state.fieldErrors.guardian} />
      <label className="check">
        <input name="reviewAgreed" type="checkbox" required />
        <span>
          I reviewed these details and any highlight video. I agree before this profile shows to
          approved coaches.
        </span>
      </label>
      <FieldError id="review-error" message={state.fieldErrors.review} />
      {askHeardAbout ? <HeardAboutSelect /> : null}
      {draft.playerId ? null : (
        <label className="check">
          <input name="rescueOptIn" type="checkbox" />
          <span>
            Email me once if I don&apos;t finish, so I can come back to this same sign-up. That
            email&apos;s only purpose is to finish this sign-up. I can unsubscribe, and it is the only
            email like it.
          </span>
        </label>
      )}
      <button className="btn gold save" type="submit" disabled={pending}>
        {pending ? "Saving…" : draft.playerId ? "Save profile" : "Create profile"}
      </button>
      {draft.playerId ? null : (
        <button className="btn navy" type="submit" formAction={saveListingDraft} formNoValidate>
          Email me a link to finish this draft
        </button>
      )}
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="field-error" id={id}>
      {message}
    </p>
  );
}

function updateStat(
  setStats: Dispatch<SetStateAction<PlayerDraft["stats"]>>,
  index: number,
  key: "name" | "value",
  value: string,
) {
  setStats((current) =>
    current.map((stat, item) => (item === index ? { ...stat, [key]: value } : stat)),
  );
}

function updateHighlight(
  setHighlights: Dispatch<SetStateAction<PlayerDraft["highlights"]>>,
  index: number,
  key: "url" | "title",
  value: string,
) {
  setHighlights((current) =>
    current.map((highlight, item) => (item === index ? { ...highlight, [key]: value } : highlight)),
  );
}
