"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { BOARD_STATE_NAMES, countiesForState, countyOptionLabel } from "@/lib/counties";
import {
  PICKUP_EVENT,
  PICKUP_LISTING_LABEL,
  PICKUP_LISTING_REGULAR,
} from "@/lib/cooperstown-pickup";
import { US_STATES } from "@/lib/states";
import { formatPosition, formatPositionOption } from "@/lib/positions";
import {
  BASEBALL_POSITIONS,
  BOARD_STATES,
  LOOKING_FOR_OPTIONS,
  PICKUP_LOOKING_FOR_OPTIONS,
  PLAYER_AGE_GROUPS,
  SCREEN1_LEVELS,
  SCREEN1_PROGRESS,
  SCREEN1_SUBHEAD,
  attributionFromSearch,
  emptyParentDraftScreen1,
  listingFromSearch,
  lookingForLabel,
  mergeAttribution,
  readParentDraftScreen1,
  screen1FieldErrors,
  screen1IsComplete,
  teamsNeedPlayersHeadline,
  withPickupSignupDefaults,
  writeParentDraftScreen1,
  GUARDIAN_CONFIRMATION,
  type DraftAttribution,
  type ParentDraftScreen1,
  type Screen1FieldErrors,
} from "@/lib/parent-draft-screen1";
import { LISTED_BY_NUMBER } from "@/lib/safety-copy";
import { readStoredUtmJson } from "@/components/utm-capture";
import { attributionFromUtmTouch, parseUtmTouch } from "@/lib/utm";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function emptySubscribe() {
  return () => {};
}

function restoredDraft(initialAttribution: DraftAttribution): ParentDraftScreen1 {
  const stored = readParentDraftScreen1(browserStorage());
  const fromUrl = attributionFromSearch(window.location.search);
  const listingFromUrl = listingFromSearch(window.location.search);
  const fromStore = attributionFromUtmTouch(parseUtmTouch(readStoredUtmJson()));
  const next = withPickupSignupDefaults({
    ...stored,
    listing: listingFromUrl || stored.listing,
    attribution: mergeAttribution(
      mergeAttribution(mergeAttribution(stored.attribution, fromStore), initialAttribution),
      fromUrl,
    ),
  });
  if (!next.guardianAgreed) return next;
  return writeParentDraftScreen1(browserStorage(), next);
}

export function ParentDraftScreen1Form({
  openNeeds,
  initialAttribution = {},
  live = false,
  draft: controlledDraft,
  onDraftChange,
  onContinue,
}: {
  openNeeds: number;
  initialAttribution?: DraftAttribution;
  live?: boolean;
  draft?: ParentDraftScreen1;
  onDraftChange?: (next: ParentDraftScreen1 | ((current: ParentDraftScreen1) => ParentDraftScreen1)) => void;
  onContinue?: (draft: ParentDraftScreen1) => void;
}) {
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  if (!hydrated) {
    return (
      <Screen1View
        openNeeds={openNeeds}
        live={live}
        draft={
          controlledDraft ??
          withPickupSignupDefaults({ ...emptyParentDraftScreen1(), attribution: initialAttribution })
        }
        onDraftChange={() => {}}
        onContinue={onContinue}
      />
    );
  }
  if (controlledDraft && onDraftChange) {
    return (
      <Screen1View
        openNeeds={openNeeds}
        live={live}
        draft={controlledDraft}
        onDraftChange={onDraftChange}
        onContinue={onContinue}
      />
    );
  }
  return (
    <HydratedScreen1
      openNeeds={openNeeds}
      initialAttribution={initialAttribution}
      live={live}
      onContinue={onContinue}
    />
  );
}

function HydratedScreen1({
  openNeeds,
  initialAttribution,
  live,
  onContinue,
}: {
  openNeeds: number;
  initialAttribution: DraftAttribution;
  live: boolean;
  onContinue?: (draft: ParentDraftScreen1) => void;
}) {
  const [draft, setDraft] = useState(() => restoredDraft(initialAttribution));

  useEffect(() => {
    if (!draft.guardianAgreed) return;
    writeParentDraftScreen1(browserStorage(), draft);
  }, [draft]);

  return (
    <Screen1View
      openNeeds={openNeeds}
      live={live}
      draft={draft}
      onDraftChange={setDraft}
      onContinue={onContinue}
    />
  );
}

function Screen1View({
  openNeeds,
  live,
  draft,
  onDraftChange,
  onContinue,
}: {
  openNeeds: number;
  live: boolean;
  draft: ParentDraftScreen1;
  onDraftChange: (next: ParentDraftScreen1 | ((current: ParentDraftScreen1) => ParentDraftScreen1)) => void;
  onContinue?: (draft: ParentDraftScreen1) => void;
}) {
  const [errors, setErrors] = useState<Screen1FieldErrors>({});
  const [confirmed, setConfirmed] = useState(false);
  const alsoPlaysSkipped = draft.alsoPlaysSkipped;
  const levelSkipped = draft.levelSkipped;
  const pickup = draft.listing === PICKUP_EVENT;
  const activeDraft = pickup ? withPickupSignupDefaults(draft) : draft;
  const countyOptions = useMemo(() => countiesForState(activeDraft.state), [activeDraft.state]);
  const stateChoices = pickup ? US_STATES : BOARD_STATES;
  const alsoPlayOptions = BASEBALL_POSITIONS.filter((position) => position !== draft.primaryPosition);

  function clearError(field: keyof Screen1FieldErrors) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function update(patch: Partial<ParentDraftScreen1>) {
    setConfirmed(false);
    if (patch.listing !== undefined) clearError("listing");
    if (patch.ageGroup) clearError("ageGroup");
    if (patch.state) {
      clearError("state");
      clearError("county");
    }
    if (patch.county) clearError("county");
    if (patch.primaryPosition) clearError("primaryPosition");
    if (patch.lookingFor) clearError("lookingFor");
    onDraftChange((current) => {
      const next = { ...current, ...patch };
      if (patch.listing !== undefined && patch.listing !== current.listing) {
        const stillPickup = patch.listing === PICKUP_EVENT;
        if (!stillPickup && next.state && !(BOARD_STATES as readonly string[]).includes(next.state)) {
          next.state = "";
          next.county = "";
        }
        if (!stillPickup && (next.lookingFor === "sub" || next.lookingFor === "guest")) {
          next.lookingFor = "";
        }
        if (stillPickup) {
          const prefilled = withPickupSignupDefaults(next);
          next.ageGroup = prefilled.ageGroup;
          next.lookingFor = prefilled.lookingFor;
        }
      }
      if (patch.state && patch.state !== current.state) next.county = "";
      if (patch.primaryPosition) {
        next.alsoPlays = current.alsoPlays.filter((position) => position !== patch.primaryPosition);
      }
      if (patch.alsoPlays) next.alsoPlaysSkipped = patch.alsoPlays.length === 0;
      if ("level" in patch) next.levelSkipped = patch.level === "";
      return next;
    });
  }

  function toggleAlsoPlay(position: string) {
    setConfirmed(false);
    onDraftChange((current) => {
      const selected = current.alsoPlays.includes(position)
        ? current.alsoPlays.filter((item) => item !== position)
        : [...current.alsoPlays, position];
      return { ...current, alsoPlays: selected, alsoPlaysSkipped: false };
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = pickup ? withPickupSignupDefaults(draft) : draft;
    const nextErrors = screen1FieldErrors(current);
    setErrors(nextErrors);
    if (!screen1IsComplete(current)) {
      setConfirmed(false);
      return;
    }
    if (!pickup && !current.guardianAgreed) {
      setConfirmed(false);
      return;
    }
    const saved = writeParentDraftScreen1(browserStorage(), { ...current, step: live ? 2 : current.step });
    if (live) {
      onContinue?.(saved);
      return;
    }
    setConfirmed(true);
  }

  return (
    <main className="draft-preview">
      <h1>{teamsNeedPlayersHeadline(openNeeds)}</h1>
      <p className="draft-preview-lead">{SCREEN1_SUBHEAD}</p>
      <p className="draft-preview-progress">{SCREEN1_PROGRESS}</p>

      {confirmed ? (
        <section className="draft-preview-confirm" role="status">
          <h2>Screen 1 is saved on this device</h2>
          <p>
            {activeDraft.ageGroup} · {activeDraft.county} County, {activeDraft.state} · {activeDraft.primaryPosition}
            {activeDraft.alsoPlays.length ? ` · also ${activeDraft.alsoPlays.join(", ")}` : ""} ·{" "}
            {lookingForLabel(activeDraft.lookingFor)}
            {activeDraft.level ? ` · ${activeDraft.level}` : ""}
          </p>
          <p>
            Screen 2 preview is next once this first screen is approved. No account, email, or Player # is
            created from this preview.
          </p>
          <button type="button" className="btn navy" onClick={() => setConfirmed(false)}>
            Edit Screen 1
          </button>
        </section>
      ) : (
        <form className="draft-preview-form" onSubmit={onSubmit} noValidate>
          {pickup ? (
            <PickupScreen1Fields
              draft={activeDraft}
              errors={errors}
              countyOptions={countyOptions}
              stateChoices={stateChoices}
              onUpdate={update}
            />
          ) : (
            <>
              <label htmlFor="draft-listing">Listing</label>
              <select
                id="draft-listing"
                name="listing"
                value={draft.listing || PICKUP_LISTING_REGULAR}
                onChange={(event) =>
                  update({ listing: event.target.value === PICKUP_EVENT ? PICKUP_EVENT : "" })
                }
              >
                <option value={PICKUP_LISTING_REGULAR}>Regular Player Pool listing</option>
                <option value={PICKUP_EVENT}>{PICKUP_LISTING_LABEL}</option>
              </select>

              <fieldset>
                <legend>Age group</legend>
                <div className="draft-chip-row" role="group" aria-label="Age group">
                  {PLAYER_AGE_GROUPS.map((age) => (
                    <button
                      key={age}
                      type="button"
                      className={draft.ageGroup === age ? "draft-chip is-on" : "draft-chip"}
                      aria-pressed={draft.ageGroup === age}
                      onClick={() => update({ ageGroup: age })}
                    >
                      {age}
                    </button>
                  ))}
                </div>
                {errors.ageGroup ? <p className="field-error">{errors.ageGroup}</p> : null}
              </fieldset>

              <fieldset>
                <legend>State</legend>
                <div className="draft-chip-row draft-chip-row-3" role="group" aria-label="State">
                  {BOARD_STATES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={draft.state === code ? "draft-chip is-on" : "draft-chip"}
                      aria-pressed={draft.state === code}
                      onClick={() => update({ state: code })}
                    >
                      {code}
                      <span className="draft-chip-sub">{BOARD_STATE_NAMES[code]}</span>
                    </button>
                  ))}
                </div>
                {errors.state ? <p className="field-error">{errors.state}</p> : null}
              </fieldset>

              <label htmlFor="draft-county">County</label>
              <select
                id="draft-county"
                name="county"
                value={draft.county}
                disabled={!draft.state}
                onChange={(event) => update({ county: event.target.value })}
              >
                <option value="">{draft.state ? "Choose a county" : "Choose a state first"}</option>
                {countyOptions.map((name) => (
                  <option key={name} value={name}>
                    {countyOptionLabel(name)}
                  </option>
                ))}
              </select>
              {errors.county ? <p className="field-error">{errors.county}</p> : null}

              <label htmlFor="draft-position">Primary position</label>
              <select
                id="draft-position"
                name="primaryPosition"
                value={draft.primaryPosition}
                onChange={(event) => update({ primaryPosition: event.target.value })}
              >
                <option value="">Choose a position</option>
                {BASEBALL_POSITIONS.map((position) => (
                  <option key={position} value={position}>
                    {formatPositionOption(position)}
                  </option>
                ))}
              </select>
              {errors.primaryPosition ? <p className="field-error">{errors.primaryPosition}</p> : null}

              <fieldset>
                <div className="draft-legend-row">
                  <legend>
                    Also plays <span className="draft-optional">optional</span>
                  </legend>
                  <button
                    type="button"
                    className={alsoPlaysSkipped ? "draft-skip is-on" : "draft-skip"}
                    aria-pressed={alsoPlaysSkipped}
                    onClick={() => update({ alsoPlays: [] })}
                  >
                    Skip
                  </button>
                </div>
                <div className="draft-chip-row" role="group" aria-label="Also plays">
                  {alsoPlayOptions.map((position) => (
                    <button
                      key={position}
                      type="button"
                      className={draft.alsoPlays.includes(position) ? "draft-chip is-on" : "draft-chip"}
                      aria-pressed={draft.alsoPlays.includes(position)}
                      aria-label={position}
                      onClick={() => toggleAlsoPlay(position)}
                    >
                      {formatPosition(position)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Looking for</legend>
                <div className="draft-chip-row draft-chip-row-3" role="group" aria-label="Looking for">
                  {LOOKING_FOR_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={draft.lookingFor === option.value ? "draft-chip is-on" : "draft-chip"}
                      aria-pressed={draft.lookingFor === option.value}
                      onClick={() => update({ lookingFor: option.value })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {errors.lookingFor ? <p className="field-error">{errors.lookingFor}</p> : null}
              </fieldset>

              <fieldset>
                <div className="draft-legend-row">
                  <legend>
                    Level <span className="draft-optional">optional</span>
                  </legend>
                  <button
                    type="button"
                    className={levelSkipped ? "draft-skip is-on" : "draft-skip"}
                    aria-pressed={levelSkipped}
                    onClick={() => update({ level: "" })}
                  >
                    Skip
                  </button>
                </div>
                <div className="draft-chip-row" role="group" aria-label="Level">
                  {SCREEN1_LEVELS.map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={draft.level === level ? "draft-chip is-on" : "draft-chip"}
                      aria-pressed={draft.level === level}
                      onClick={() => update({ level: draft.level === level ? "" : level })}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </fieldset>

              <p className="meta">{LISTED_BY_NUMBER}</p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.guardianAgreed}
                  onChange={(event) => update({ guardianAgreed: event.target.checked })}
                />
                <span>{GUARDIAN_CONFIRMATION}</span>
              </label>
              <button type="submit" className="btn gold draft-preview-cta" disabled={!draft.guardianAgreed}>
                See my player&apos;s card →
              </button>
            </>
          )}
        </form>
      )}
      {live ? null : <p className="draft-preview-note">Preview only. Live parent sign-up is unchanged.</p>}
    </main>
  );
}

function PickupScreen1Fields({
  draft,
  errors,
  countyOptions,
  stateChoices,
  onUpdate,
}: {
  draft: ParentDraftScreen1;
  errors: Screen1FieldErrors;
  countyOptions: string[];
  stateChoices: readonly string[];
  onUpdate: (patch: Partial<ParentDraftScreen1>) => void;
}) {
  const ready = screen1IsComplete(draft);
  return (
    <>
      <p className="meta">
        Cooperstown Pickup Team July 14–20. Confirm the four fields below. Listings can use any U.S. state
        and county. Regular listings stay in Indiana, Illinois, and Ohio.
      </p>

      <fieldset>
        <legend>Age</legend>
        <div className="draft-chip-row" role="group" aria-label="Age">
          {PLAYER_AGE_GROUPS.map((age) => (
            <button
              key={age}
              type="button"
              className={draft.ageGroup === age ? "draft-chip is-on" : "draft-chip"}
              aria-pressed={draft.ageGroup === age}
              onClick={() => onUpdate({ ageGroup: age })}
            >
              {age}
            </button>
          ))}
        </div>
        {errors.ageGroup ? <p className="field-error">{errors.ageGroup}</p> : null}
      </fieldset>

      <fieldset>
        <legend>State / County</legend>
        <label htmlFor="draft-state">State</label>
        <select
          id="draft-state"
          name="state"
          value={draft.state}
          onChange={(event) => onUpdate({ state: event.target.value })}
        >
          <option value="">Choose a state</option>
          {stateChoices.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        {errors.state ? <p className="field-error">{errors.state}</p> : null}

        <label htmlFor="draft-county">County</label>
        <select
          id="draft-county"
          name="county"
          value={draft.county}
          disabled={!draft.state}
          onChange={(event) => onUpdate({ county: event.target.value })}
        >
          <option value="">{draft.state ? "Choose a county" : "Choose a state first"}</option>
          {countyOptions.map((name) => (
            <option key={name} value={name}>
              {countyOptionLabel(name)}
            </option>
          ))}
        </select>
        {errors.county ? <p className="field-error">{errors.county}</p> : null}
      </fieldset>

      <label htmlFor="draft-position">Position</label>
      <select
        id="draft-position"
        name="primaryPosition"
        value={draft.primaryPosition}
        onChange={(event) => onUpdate({ primaryPosition: event.target.value })}
      >
        <option value="">Choose a position</option>
        {BASEBALL_POSITIONS.map((position) => (
          <option key={position} value={position}>
            {formatPositionOption(position)}
          </option>
        ))}
      </select>
      {errors.primaryPosition ? <p className="field-error">{errors.primaryPosition}</p> : null}

      <fieldset>
        <legend>Availability</legend>
        <div className="draft-chip-row" role="group" aria-label="Availability">
          {PICKUP_LOOKING_FOR_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={draft.lookingFor === option.value ? "draft-chip is-on" : "draft-chip"}
              aria-pressed={draft.lookingFor === option.value}
              onClick={() => onUpdate({ lookingFor: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        {errors.lookingFor ? <p className="field-error">{errors.lookingFor}</p> : null}
      </fieldset>

      <p className="meta">{LISTED_BY_NUMBER}</p>
      <p className="meta">
        You can add birth year, extra positions, skill level, video, stats, and notes after you see the
        Player # card.
      </p>
      <button type="submit" className="btn gold draft-preview-cta" disabled={!ready}>
        See my player&apos;s card →
      </button>
    </>
  );
}
