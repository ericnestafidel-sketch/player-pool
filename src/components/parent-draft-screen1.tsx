"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type RefObject } from "react";
import { CountyTypeahead, type CountyTypeaheadHandle } from "@/components/county-typeahead";
import { COUNTY_PICK_FROM_LIST } from "@/lib/county-typeahead";
import { BOARD_STATE_NAMES } from "@/lib/counties";
import { PICKUP_EVENT, PICKUP_LISTING_LABEL } from "@/lib/cooperstown-pickup";
import { US_STATES } from "@/lib/states";
import { formatPositionOption } from "@/lib/positions";
import {
  BASEBALL_POSITIONS,
  BOARD_STATES,
  LOOKING_FOR_OPTIONS,
  PICKUP_LOOKING_FOR_OPTIONS,
  PLAYER_AGE_GROUPS,
  SCREEN1_OPTIONAL_LATER,
  SCREEN1_PRIVACY_LINE,
  SCREEN1_PROGRESS,
  SCREEN1_SUBHEAD,
  attributionFromSearch,
  emptyParentDraftScreen1,
  freeSpotsLine,
  listingFromSearch,
  lookingForLabel,
  mergeAttribution,
  readParentDraftScreen1,
  screen1FieldErrors,
  screen1IsComplete,
  teamsNeedPlayersHeadline,
  verifiedFreeSpots,
  withPickupSignupDefaults,
  writeParentDraftScreen1,
  type DraftAttribution,
  type ParentDraftScreen1,
  type Screen1FieldErrors,
} from "@/lib/parent-draft-screen1";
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
  freeSpots = null,
  initialAttribution = {},
  live = false,
  draft: controlledDraft,
  onDraftChange,
  onContinue,
}: {
  openNeeds: number;
  freeSpots?: number | null;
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
        freeSpots={freeSpots}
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
        freeSpots={freeSpots}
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
      freeSpots={freeSpots}
      initialAttribution={initialAttribution}
      live={live}
      onContinue={onContinue}
    />
  );
}

function HydratedScreen1({
  openNeeds,
  freeSpots,
  initialAttribution,
  live,
  onContinue,
}: {
  openNeeds: number;
  freeSpots: number | null;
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
      freeSpots={freeSpots}
      live={live}
      draft={draft}
      onDraftChange={setDraft}
      onContinue={onContinue}
    />
  );
}

function Screen1Trust({ freeSpots }: { freeSpots: number | null }) {
  const spotsLeft = verifiedFreeSpots(freeSpots);
  return (
    <div className="draft-preview-trust-block">
      {spotsLeft == null ? (
        <p className="draft-preview-lead">First 100 players list free for Spring 2027. No card.</p>
      ) : (
        <p className="draft-preview-lead">{freeSpotsLine(spotsLeft)}</p>
      )}
      <p className="draft-preview-trust">{SCREEN1_PRIVACY_LINE}</p>
    </div>
  );
}

function Screen1View({
  openNeeds,
  freeSpots,
  live,
  draft,
  onDraftChange,
  onContinue,
}: {
  openNeeds: number;
  freeSpots: number | null;
  live: boolean;
  draft: ParentDraftScreen1;
  onDraftChange: (next: ParentDraftScreen1 | ((current: ParentDraftScreen1) => ParentDraftScreen1)) => void;
  onContinue?: (draft: ParentDraftScreen1) => void;
}) {
  const [errors, setErrors] = useState<Screen1FieldErrors>({});
  const [confirmed, setConfirmed] = useState(false);
  const countyRef = useRef<CountyTypeaheadHandle>(null);
  const pickup = draft.listing === PICKUP_EVENT;
  const activeDraft = pickup ? withPickupSignupDefaults(draft) : draft;
  const stateChoices = pickup ? US_STATES : BOARD_STATES;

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
      return next;
    });
  }

  function draftWithResolvedCounty(current: ParentDraftScreen1): {
    draft: ParentDraftScreen1;
    unresolved: boolean;
  } {
    const resolved = countyRef.current?.resolveTyped();
    if (resolved?.county) {
      if (resolved.county !== current.county) update({ county: resolved.county });
      return { draft: { ...current, county: resolved.county }, unresolved: false };
    }
    return { draft: current, unresolved: Boolean(resolved?.unresolved) };
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = pickup ? withPickupSignupDefaults(draft) : draft;
    const resolved = draftWithResolvedCounty(current);
    const nextErrors = screen1FieldErrors(resolved.draft);
    if (resolved.unresolved) {
      nextErrors.county = COUNTY_PICK_FROM_LIST;
      countyRef.current?.openSuggestions();
    }
    setErrors(nextErrors);
    if (!screen1IsComplete(resolved.draft) || resolved.unresolved) {
      setConfirmed(false);
      if (nextErrors.county) {
        requestAnimationFrame(() => countyRef.current?.reveal());
      }
      return;
    }
    const saved = writeParentDraftScreen1(browserStorage(), {
      ...resolved.draft,
      step: live ? 2 : resolved.draft.step,
    });
    if (live) {
      onContinue?.(saved);
      return;
    }
    setConfirmed(true);
  }

  return (
    <main className="draft-preview draft-screen1">
      <h1>{teamsNeedPlayersHeadline(openNeeds)}</h1>
      <p className="draft-preview-lead">{SCREEN1_SUBHEAD}</p>
      <p className="draft-preview-progress">{SCREEN1_PROGRESS}</p>
      <Screen1Trust freeSpots={freeSpots} />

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
        <form
          className="draft-preview-form"
          onSubmit={onSubmit}
          onPointerDownCapture={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest("button[type='submit']")) countyRef.current?.resolveTyped();
          }}
          noValidate
        >
          {pickup ? (
            <PickupScreen1Fields
              draft={activeDraft}
              errors={errors}
              stateChoices={stateChoices}
              countyRef={countyRef}
              onUpdate={update}
            />
          ) : (
            <>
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
              <CountyTypeahead
                key={draft.state || "no-state"}
                ref={countyRef}
                state={draft.state}
                value={draft.county}
                disabled={!draft.state}
                error={errors.county}
                onChange={(county) => {
                  if (county && county === draft.county) return;
                  update({ county });
                }}
              />
              <p className="meta draft-county-help">County and state only. No town or street address.</p>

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

              <p className="meta">{SCREEN1_OPTIONAL_LATER}</p>
              <div className="draft-preview-publish-bar">
                <button type="submit" className="btn gold draft-preview-cta">
                  See my player&apos;s card →
                </button>
              </div>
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
  stateChoices,
  countyRef,
  onUpdate,
}: {
  draft: ParentDraftScreen1;
  errors: Screen1FieldErrors;
  stateChoices: readonly string[];
  countyRef: RefObject<CountyTypeaheadHandle | null>;
  onUpdate: (patch: Partial<ParentDraftScreen1>) => void;
}) {
  return (
    <>
      <p className="meta">
        {PICKUP_LISTING_LABEL}. Confirm the four fields below. Listings can use any U.S. state and county.
        Regular listings stay in Indiana, Illinois, and Ohio.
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
        <CountyTypeahead
          key={draft.state || "no-state"}
          ref={countyRef}
          state={draft.state}
          value={draft.county}
          disabled={!draft.state}
          error={errors.county}
          onChange={(county) => {
            if (county && county === draft.county) return;
            onUpdate({ county });
          }}
        />
        <p className="meta draft-county-help">County and state only. No town or street address.</p>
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

      <p className="meta">{SCREEN1_OPTIONAL_LATER}</p>
      <div className="draft-preview-publish-bar">
        <button type="submit" className="btn gold draft-preview-cta">
          See my player&apos;s card →
        </button>
      </div>
    </>
  );
}
