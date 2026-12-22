"use client";

import { useSignUp } from "@clerk/nextjs";
import Link from "next/link";
import { useState } from "react";
import { SCREEN3_HEADLINE, SCREEN3_PROGRESS, type ParentDraftScreen1 } from "@/lib/parent-draft-screen1";
import { saveParentSignupEmailDraft } from "@/app/(private)/sign-up/actions";

export function ParentSignupScreen3({
  draft,
  clerkReady,
  onDraftChange,
  onVerified,
  onBack,
}: {
  draft: ParentDraftScreen1;
  clerkReady: boolean;
  onDraftChange: (patch: Partial<ParentDraftScreen1>) => void;
  onVerified: (token: string) => Promise<void>;
  onBack: () => void;
}) {
  if (!clerkReady) {
    return (
      <main className="draft-preview">
        <h1>{SCREEN3_HEADLINE}</h1>
        <p className="draft-preview-progress">{SCREEN3_PROGRESS}</p>
        <p className="lead">Accounts need Clerk keys before anyone can sign up.</p>
        <button type="button" className="draft-skip" onClick={onBack}>
          Back to the card
        </button>
      </main>
    );
  }
  return (
    <ClerkScreen3
      draft={draft}
      onDraftChange={onDraftChange}
      onVerified={onVerified}
      onBack={onBack}
    />
  );
}

function ClerkScreen3({
  draft,
  onDraftChange,
  onVerified,
  onBack,
}: {
  draft: ParentDraftScreen1;
  onDraftChange: (patch: Partial<ParentDraftScreen1>) => void;
  onVerified: (token: string) => Promise<void>;
  onBack: () => void;
}) {
  const { signUp, fetchStatus } = useSignUp();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState(draft.draftToken);
  const busy = fetchStatus === "fetching";

  async function sendLinks() {
    setError(null);
    const saved = await saveParentSignupEmailDraft({
      draft,
      email: draft.email,
      rescueOptIn: draft.rescueOptIn,
    });
    if (!saved.ok) {
      setError(saved.error);
      return;
    }
    setToken(saved.token);
    onDraftChange({ draftToken: saved.token, email: draft.email, step: 3 });
    if (!signUp) {
      setError("Sign-up is not ready yet. Try again in a moment.");
      return;
    }
    const created = await signUp.create({
      emailAddress: draft.email,
      unsafeMetadata: { signupIntent: "parent" },
    });
    if (created.error) {
      setError(created.error.message || "Could not start email sign-up.");
      return;
    }
    const verificationUrl = `${window.location.origin}/sign-up/verify?draft=${encodeURIComponent(saved.token)}`;
    const link = await signUp.verifications.sendEmailLink({ verificationUrl });
    const codeSend = await signUp.verifications.sendEmailCode();
    if (link.error && codeSend.error) {
      setError(link.error.message || codeSend.error.message || "Could not send the email.");
      return;
    }
    setSent(true);
    void signUp.verifications.waitForEmailLinkVerification().then(async (result) => {
      if (result.error) return;
      if (signUp.status === "complete") {
        await signUp.finalize();
        await onVerified(saved.token);
      }
    });
  }

  async function verifyCode() {
    setError(null);
    if (!signUp) return;
    const verified = await signUp.verifications.verifyEmailCode({ code });
    if (verified.error) {
      setError(verified.error.message || "That code did not work.");
      return;
    }
    if (signUp.status === "complete") {
      await signUp.finalize();
      await onVerified(token);
      return;
    }
    setError("Enter the code from the email, or open the magic link.");
  }

  return (
    <main className="draft-preview">
      <h1>{SCREEN3_HEADLINE}</h1>
      <p className="draft-preview-progress">{SCREEN3_PROGRESS}</p>
      <p className="draft-preview-lead">
        We&apos;ll email a magic link and a verification code. No password to invent. You can add a password
        later in your account if you want one.
      </p>
      <label htmlFor="signup-email">Email</label>
      <input
        id="signup-email"
        type="email"
        autoComplete="email"
        value={draft.email}
        onChange={(event) => onDraftChange({ email: event.target.value })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={draft.rescueOptIn}
          onChange={(event) => onDraftChange({ rescueOptIn: event.target.checked })}
        />
        <span>
          Email me once if I don&apos;t finish, so I can come back to this same sign-up. That email&apos;s
          only purpose is to finish this sign-up. I can unsubscribe, and it is the only email like it.
        </span>
      </label>
      {sent ? (
        <>
          <p className="draft-preview-lead">
            Check your email for the magic link and the verification code. If Facebook opens the link in
            another browser, the saved draft still publishes.
          </p>
          <label htmlFor="signup-code">Verification code</label>
          <input
            id="signup-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <button type="button" className="btn gold draft-preview-cta" disabled={busy} onClick={() => void verifyCode()}>
            Verify and publish
          </button>
        </>
      ) : (
        <button type="button" className="btn gold draft-preview-cta" disabled={busy} onClick={() => void sendLinks()}>
          Email me a link and code
        </button>
      )}
      {error ? <p className="field-error">{error}</p> : null}
      <p>
        <button type="button" className="draft-skip" onClick={onBack}>
          Back to the card
        </button>
      </p>
      <p className="draft-preview-note">
        Already listed a player? <Link href="/sign-in">Sign in</Link>
      </p>
    </main>
  );
}
