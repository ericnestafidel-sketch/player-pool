"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveCoachDraft, submitCoachApplicationForm, type CoachApplyState } from "@/app/(private)/coach/apply/actions";
import { PROOF_PLATFORMS, SLIM_REFERENCE_ROLES } from "@/lib/coach-proof";
import type { CoachDraftPayload } from "@/lib/signup-draft";
import { UtmHiddenFields } from "@/components/utm-hidden-fields";

const initial: CoachApplyState = { fieldErrors: {} };

export function CoachApplyForm({ draft }: { draft?: CoachDraftPayload | null }) {
  const [state, action, pending] = useActionState(submitCoachApplicationForm, initial);
  const values = state.values ?? draft ?? null;
  return (
    <form action={action}>
      <input type="hidden" name="application" value="slim" />
      <UtmHiddenFields />
      {state.error ? <p className="field-error">{state.error}</p> : null}
      <p className="meta">Name, team, and county. Proof: choose any one. Review is by hand, usually within 24–48 hours.</p>
      <label htmlFor="fullName">Full name</label>
      <input id="fullName" name="fullName" required autoComplete="name" defaultValue={values?.fullName ?? ""} />
      <FieldError message={state.fieldErrors.fullName} />
      <label htmlFor="teamName">Team name</label>
      <input id="teamName" name="teamName" required defaultValue={values?.teamName ?? ""} />
      <FieldError message={state.fieldErrors.teamName} />
      <label htmlFor="state">State</label>
      <select id="state" name="state" required defaultValue={values?.state ?? ""}>
        <option value="">Select…</option>
        <option value="IN">Indiana</option>
        <option value="IL">Illinois</option>
        <option value="OH">Ohio</option>
      </select>
      <FieldError message={state.fieldErrors.state} />
      <label htmlFor="county">County</label>
      <input id="county" name="county" required defaultValue={values?.county ?? ""} />
      <p className="meta">County and state only. We don&apos;t ask for a town.</p>
      <FieldError message={state.fieldErrors.county} />
      <fieldset>
        <legend>Proof: choose any one</legend>
        <label htmlFor="proofUrl">Link</label>
        <input
          id="proofUrl"
          name="proofUrl"
          type="url"
          inputMode="url"
          placeholder="https://"
          defaultValue={values?.proofUrl ?? ""}
        />
        <p className="meta">An https team site, league listing, social page, or roster link.</p>
        <FieldError message={state.fieldErrors.proof} />
        <label htmlFor="proofPlatform">Team ID or team name on</label>
        <select id="proofPlatform" name="proofPlatform" defaultValue={values?.proofPlatform ?? ""}>
          <option value="">Choose a platform…</option>
          {PROOF_PLATFORMS.map((platform) => (
            <option key={platform.id} value={platform.id}>
              {platform.label}
            </option>
          ))}
        </select>
        <label htmlFor="proofTeamId">Team ID or team name</label>
        <input id="proofTeamId" name="proofTeamId" defaultValue={values?.proofTeamId ?? ""} />
        <FieldError message={state.fieldErrors.proofPlatform} />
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
          A league director, tournament director, or club admin. Admins see this name and email. It is
          not public.
        </p>
        <FieldError message={state.fieldErrors.refEmail} />
        <label className="check">
          <input name="verifyByEmail" type="checkbox" defaultChecked={values?.verifyByEmail ?? false} />
          <span>Verify me by email. An admin will email my account address with a question or two before approving.</span>
        </label>
      </fieldset>
      <label className="check">
        <input id="eligibility" name="eligibility" type="checkbox" required />
        <span>
          I have no disqualifying criminal record or sanctions. I have not been convicted of, or
          charged and awaiting trial for, a crime involving a child, sexual misconduct, or violence.
          I am not on a sex-offender registry, and I am not suspended or sanctioned by SafeSport or
          any sports organization.
        </span>
      </label>
      <FieldError message={state.fieldErrors.eligibility} />
      <label className="check">
        <input id="safetyRules" name="safetyRules" type="checkbox" required />
        <span>
          I agree to the safety rules in the <Link href="/conduct">Coach Code of Conduct</Link>,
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
