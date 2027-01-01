"use client";

import { useState } from "react";
import { requestParentDraftFinishLaterLink } from "@/app/(private)/sign-up/actions";
import type { ParentDraftScreen1 } from "@/lib/parent-draft-screen1";

export const FINISH_LATER_PROMPT = "Not ready? Email me a link to finish later";

export function ParentSignupFinishLater({
  draft,
  onSaved,
}: {
  draft: ParentDraftScreen1;
  onSaved: (patch: Partial<ParentDraftScreen1>) => void;
}) {
  const [email, setEmail] = useState(draft.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function sendLink() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await requestParentDraftFinishLaterLink({ draft, email });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved({ email, draftToken: result.token });
    setNotice(
      result.alreadySent
        ? "We already emailed that private link. Check your inbox, including spam."
        : "Check your email for a private link back to this same card. It does not publish the listing.",
    );
  }

  return (
    <section className="draft-preview-finish-later">
      <p className="draft-preview-finish-later-title">{FINISH_LATER_PROMPT}</p>
      <p className="draft-preview-note">
        Optional. We email a private link to this adult address only. The listing stays unpublished.
      </p>
      <label htmlFor="finish-later-email">Parent email</label>
      <input
        id="finish-later-email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <button type="button" className="btn navy draft-preview-finish-later-cta" disabled={busy} onClick={() => void sendLink()}>
        Email me the link
      </button>
      {error ? <p className="field-error">{error}</p> : null}
      {notice ? <p className="draft-preview-note">{notice}</p> : null}
    </section>
  );
}
