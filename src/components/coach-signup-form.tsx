"use client";

import Link from "next/link";
import { useActionState } from "react";
import { COACH_SIGNUP_AGE_GROUPS, ORGANIZATIONS, REFERENCE_ROLES } from "@/lib/coach-options";
import type { CoachApplicationValues } from "@/lib/coach-application";
import { US_STATES } from "@/lib/states";
import { submitCoach, type CoachFormState } from "@/app/(private)/coach/signup/actions";

const initial: CoachFormState = { fieldErrors: {} };

export function CoachSignupForm() {
  const [state, action, pending] = useActionState(submitCoach, initial);
  return (
    <CoachSignupFields
      key={state.revision ?? "initial"}
      state={state}
      action={action}
      pending={pending}
      values={state.values}
    />
  );
}

function CoachSignupFields({
  state,
  action,
  pending,
  values,
}: {
  state: CoachFormState;
  action: (formData: FormData) => void;
  pending: boolean;
  values?: CoachApplicationValues;
}) {
  return (
    <form action={action}>
      {state.error ? <p className="field-error">{state.error}</p> : null}
      <h2>2. Coach details and verification links</h2>
      <p className="meta">
        Required: full name, team name, age group, state, and county. Also required: at least one
        proof link, or a request for a short call. Phone, organization, years coaching, and the note
        below are optional.
      </p>
      <label htmlFor="fullName">Full name</label>
      <input id="fullName" name="fullName" required autoComplete="name" defaultValue={values?.fullName ?? ""} />
      <FieldError message={state.fieldErrors.fullName} />
      <p className="meta">
        We use the email on this account for review. It is never shown to parents or on player pages.
      </p>
      <label htmlFor="phone">Phone (optional)</label>
      <input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={values?.phone ?? ""} />
      <p className="meta">It stays off player pages.</p>
      <FieldError message={state.fieldErrors.phone} />
      <label htmlFor="teamName">Team name</label>
      <input id="teamName" name="teamName" required defaultValue={values?.teamName ?? ""} />
      <FieldError message={state.fieldErrors.teamName} />
      <label htmlFor="organization">Organization (optional)</label>
      <select id="organization" name="organization" defaultValue={values?.organization ?? ""}>
        <option value="">Select…</option>
        {ORGANIZATIONS.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <FieldError message={state.fieldErrors.organization} />
      <label htmlFor="agesCoached">Age group coached</label>
      <select id="agesCoached" name="agesCoached" required defaultValue={values?.agesCoached ?? ""}>
        <option value="">Select…</option>
        {COACH_SIGNUP_AGE_GROUPS.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <FieldError message={state.fieldErrors.agesCoached} />
      <label htmlFor="yearsExperience">Years coaching (optional)</label>
      <input
        id="yearsExperience"
        name="yearsExperience"
        inputMode="numeric"
        defaultValue={values?.yearsExperience ?? ""}
      />
      <FieldError message={state.fieldErrors.yearsExperience} />
      <label htmlFor="state">State</label>
      <select id="state" name="state" required defaultValue={values?.state ?? ""}>
        <option value="">Select…</option>
        {US_STATES.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <FieldError message={state.fieldErrors.state} />
      <label htmlFor="county">County</label>
      <input id="county" name="county" required defaultValue={values?.county ?? ""} />
      <FieldError message={state.fieldErrors.county} />
      <fieldset className="field">
        <legend>Proof you coach this team (required)</legend>
        <p className="meta">Required: at least one link, or the call request. More than one is fine.</p>
        <label htmlFor="websiteUrl">Team website</label>
        <input
          id="websiteUrl"
          name="websiteUrl"
          type="url"
          placeholder="https://"
          defaultValue={values?.websiteUrl ?? ""}
        />
        <label htmlFor="leagueUrl">USSSA or other league listing</label>
        <input
          id="leagueUrl"
          name="leagueUrl"
          type="url"
          placeholder="https://"
          defaultValue={values?.leagueUrl ?? ""}
        />
        <label htmlFor="socialUrl">Team social media page</label>
        <input
          id="socialUrl"
          name="socialUrl"
          type="url"
          placeholder="https://"
          defaultValue={values?.socialUrl ?? ""}
        />
        <label htmlFor="rosterUrl">Tournament roster link</label>
        <input
          id="rosterUrl"
          name="rosterUrl"
          type="url"
          placeholder="https://"
          defaultValue={values?.rosterUrl ?? ""}
        />
        <label className="check">
          <input
            id="callRequested"
            name="callRequested"
            type="checkbox"
            defaultChecked={values?.callRequested ?? false}
          />
          <span>Request a short call with our staff instead</span>
        </label>
        <FieldError message={state.fieldErrors.proof} />
      </fieldset>
      <label htmlFor="useNote">How will you use Player Pool? (optional)</label>
      <textarea id="useNote" name="useNote" rows={4} defaultValue={values?.useNote ?? ""} />
      <FieldError message={state.fieldErrors.useNote} />
      <div className="section-card">
        <h2>3. Reference and conduct checkboxes</h2>
        <p className="meta" style={{ marginTop: 0 }}>
          Optional. We may ask for one before approval. If you add a reference, include a name and an
          email or phone. Role and team are optional too. The reference stays on file and is not shown
          to parents. Both checkboxes below are required.
        </p>
        <label htmlFor="refName">Reference name (optional)</label>
        <input id="refName" name="refName" defaultValue={values?.refName ?? ""} />
        <FieldError message={state.fieldErrors.refName} />
        <label htmlFor="refRole">Role (optional)</label>
        <select id="refRole" name="refRole" defaultValue={values?.refRole ?? ""}>
          <option value="">Select…</option>
          {REFERENCE_ROLES.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <FieldError message={state.fieldErrors.refRole} />
        <label htmlFor="refTeam">Their team / organization (optional)</label>
        <input id="refTeam" name="refTeam" defaultValue={values?.refTeam ?? ""} />
        <FieldError message={state.fieldErrors.refTeam} />
        <label htmlFor="refContact">Email or phone (optional)</label>
        <input id="refContact" name="refContact" defaultValue={values?.refContact ?? ""} />
        <FieldError message={state.fieldErrors.refContact} />
      </div>
      <label className="check">
        <input
          id="eligibility"
          name="eligibility"
          type="checkbox"
          required
          defaultChecked={values?.eligibility ?? false}
        />
        <span>
          I have no disqualifying criminal record or sanctions. I have not been convicted of, or
          charged and awaiting trial for, a crime involving a child, sexual misconduct, or violence.
          I am not on a sex-offender registry, and I am not suspended or sanctioned by SafeSport or
          any sports organization.
        </span>
      </label>
      <FieldError message={state.fieldErrors.eligibility} />
      <label className="check">
        <input
          id="safetyRules"
          name="safetyRules"
          type="checkbox"
          required
          defaultChecked={values?.safetyRules ?? false}
        />
        <span>
          I agree to the safety rules in the <Link href="/conduct">Coach Code of Conduct</Link>,
          including contacting parents only and no one-on-one contact with a player, and to the{" "}
          <Link href="/terms">Terms of Use</Link>.
        </span>
      </label>
      <FieldError message={state.fieldErrors.safetyRules} />
      <h2>4. Submit, then wait for review</h2>
      <p className="meta">
        After you submit, the application is in review. Board posting unlocks when it is approved.
      </p>
      <button className="btn gold" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Submit request"}
      </button>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="field-error">{message}</p>;
}
