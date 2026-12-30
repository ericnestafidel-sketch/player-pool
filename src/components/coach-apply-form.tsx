"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveCoachDraft, submitCoachApplicationForm, type CoachApplyState } from "@/app/(private)/coach/apply/actions";
import { SLIM_REFERENCE_ROLES } from "@/lib/coach-proof";
import { COACH_APPROVAL_WORDING, COACH_PROOF_REQUIREMENT } from "@/lib/coach-approval-copy";
import { COACH_SIGNUP_AGE_GROUPS } from "@/lib/coach-options";
import { countiesForState, countyOptionLabel } from "@/lib/counties";
import { PICKUP_COACH_INVITE } from "@/lib/cooperstown-pickup";
import { US_STATES } from "@/lib/states";
import type { CoachDraftPayload } from "@/lib/signup-draft";
import { UtmHiddenFields } from "@/components/utm-hidden-fields";

const initial: CoachApplyState = { fieldErrors: {} };

export function CoachApplyForm({
  draft,
  pickupCoach = false,
}: {
  draft?: CoachDraftPayload | null;
  pickupCoach?: boolean;
}) {
  const [state, action, pending] = useActionState(submitCoachApplicationForm, initial);
  const values = state.values ?? draft ?? null;
  const [stateCode, setStateCode] = useState(values?.state ?? "");
  const [county, setCounty] = useState(values?.county ?? "");
  const countyOptions = countiesForState(stateCode);
  const pickedAges = new Set(
    (values?.agesCoached ?? "")
      .split(",")
      .map((age) => age.trim())
      .filter(Boolean),
  );
  return (
    <form action={action}>
      <input type="hidden" name="application" value="slim" />
      {pickupCoach ? <input type="hidden" name="pickup" value={PICKUP_COACH_INVITE} /> : null}
      <UtmHiddenFields />
      {state.error ? <p className="field-error">{state.error}</p> : null}
      <p className="meta">
        Team, age group, and county. {COACH_PROOF_REQUIREMENT} {COACH_APPROVAL_WORDING} Review is by
        hand, usually within 24–48 hours.
      </p>
      <label htmlFor="teamName">Team name</label>
      <input id="teamName" name="teamName" required defaultValue={values?.teamName ?? ""} />
      <FieldError message={state.fieldErrors.teamName} />
      <p id="ages-label" className="meta">
        <strong>Age group</strong>
      </p>
      <div className="age-picks" role="group" aria-labelledby="ages-label">
        {COACH_SIGNUP_AGE_GROUPS.map((age) => (
          <label className="check" key={age}>
            <input type="checkbox" name="agesCoached" value={age} defaultChecked={pickedAges.has(age)} />
            <span>{age}</span>
          </label>
        ))}
      </div>
      <FieldError message={state.fieldErrors.agesCoached} />
      <label htmlFor="state">State</label>
      {pickupCoach ? (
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
          <option value="">Select…</option>
          {US_STATES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      ) : (
        <select id="state" name="state" required defaultValue={values?.state ?? ""}>
          <option value="">Select…</option>
          <option value="IN">Indiana</option>
          <option value="IL">Illinois</option>
          <option value="OH">Ohio</option>
        </select>
      )}
      <FieldError message={state.fieldErrors.state} />
      <label htmlFor="county">County</label>
      {pickupCoach ? (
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
        <input id="county" name="county" required defaultValue={values?.county ?? ""} />
      )}
      <p className="meta">
        {pickupCoach
          ? "Cooperstown Pickup coach invite. Any U.S. state. County and state only. Approval is still by hand."
          : "County and state only. We don't ask for a town."}
      </p>
      <FieldError message={state.fieldErrors.county} />
      <label htmlFor="proofUrl">Team website, tournament listing, or social page (optional)</label>
      <input
        id="proofUrl"
        name="proofUrl"
        type="url"
        inputMode="url"
        placeholder="https://"
        defaultValue={values?.proofUrl ?? ""}
      />
      <p className="meta">Optional, but adding one speeds up approval. Use an https link.</p>
      <FieldError message={state.fieldErrors.proof} />
      <label htmlFor="fullName">Full name (optional)</label>
      <input id="fullName" name="fullName" autoComplete="name" defaultValue={values?.fullName ?? ""} />
      <FieldError message={state.fieldErrors.fullName} />
      <details className="section-card">
        <summary>Optional reference (admins only)</summary>
        <label htmlFor="refName">Reference name</label>
        <input id="refName" name="refName" autoComplete="off" defaultValue={values?.refName ?? ""} />
        <label htmlFor="refRole">Reference role</label>
        <select id="refRole" name="refRole" defaultValue={values?.refRole ?? ""}>
          <option value="">Choose…</option>
          {SLIM_REFERENCE_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
        <label htmlFor="refEmail">Reference email</label>
        <input
          id="refEmail"
          name="refEmail"
          type="email"
          autoComplete="off"
          defaultValue={values?.refEmail ?? ""}
        />
        <p className="meta">
          A league director or club admin. Admins see this name and email. It is not public. No file
          uploads.
        </p>
        <FieldError message={state.fieldErrors.refEmail} />
      </details>
      <label className="check">
        <input id="eligibility" name="eligibility" type="checkbox" defaultChecked={values?.eligibility ?? false} />
        <span>
          Optional: I have no disqualifying criminal record or sanctions. I have not been convicted of,
          or charged and awaiting trial for, a crime involving a child, sexual misconduct, or violence.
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
          defaultChecked={values?.safetyRules ?? false}
        />
        <span>
          Optional: I agree to the safety rules in the <Link href="/conduct">Coach Code of Conduct</Link>,
          including contacting parents only and no one-on-one contact with a player, and to the{" "}
          <Link href="/terms">Terms of Use</Link>.
        </span>
      </label>
      <FieldError message={state.fieldErrors.safetyRules} />
      <label className="check">
        <input name="rescueOptIn" type="checkbox" />
        <span>
          Email me once if I don&apos;t finish, so I can come back to this same application. That
          email&apos;s only purpose is to finish this application. I can unsubscribe, and it is the only
          email like it.
        </span>
      </label>
      <button className="btn gold" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Submit application"}
      </button>
      <button className="btn navy" type="submit" formAction={saveCoachDraft} formNoValidate>
        Email me a link to finish this draft
      </button>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="field-error">{message}</p>;
}
