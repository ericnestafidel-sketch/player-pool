"use client";

import { useActionState, useState } from "react";
import { deleteMyAccount, type DeleteAccountState } from "@/app/(private)/parent/actions";

const initial: DeleteAccountState = {};

/** Parent self-serve account deletion. Step 1 opens the warning; step 2 needs the checkbox. */
export function DeleteAccountForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteMyAccount, initial);

  if (!open) {
    return (
      <div className="danger-zone">
        <h3>Delete my account</h3>
        <p className="meta">
          Deletes your parent account, all of your player profiles, and your messages with coaches.
        </p>
        <button className="btn btn-outline" type="button" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      </div>
    );
  }
  return (
    <div className="danger-zone">
      <h3>Delete my account?</h3>
      <p>
        This permanently deletes your parent account, every player profile on it, and your messages
        with coaches. Coaches will no longer see your players. This cannot be undone.
      </p>
      <p className="meta">
        If you may want a refund for a listing, ask for it before deleting. Deleting the account
        also deletes the view record used to check refund eligibility.
      </p>
      <form action={action}>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "10px 0" }}>
          <input type="checkbox" name="confirm" value="yes" required /> I understand this permanently
          deletes my account and all of my players.
        </label>
        <div className="roster-actions">
          <button className="btn btn-danger" type="submit" disabled={pending}>
            {pending ? "Deleting…" : "Yes, delete my account"}
          </button>
          <button className="btn btn-outline" type="button" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
        {state.error ? <p className="field-error">{state.error}</p> : null}
      </form>
    </div>
  );
}
