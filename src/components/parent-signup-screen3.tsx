"use client";

import { useSignUp } from "@clerk/nextjs";
import { useRef, useState } from "react";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { SCREEN3_HEADLINE, SCREEN3_PROGRESS, type ParentDraftScreen1 } from "@/lib/parent-draft-screen1";
import {
  normalizeSignupVerificationCode,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";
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

function clerkErrorMessage(error: { message?: string; code?: string } | null | undefined, fallback: string): string {
  if (error?.code === "protect_check_execution_failed" || error?.code === "protect_check_script_load_failed") {
    return "The bot check did not finish. Try again.";
  }
  return error?.message || fallback;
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
  const { signUp } = useSignUp();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState(draft.draftToken);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const published = useRef(false);

  async function finishPublish(nextToken: string) {
    if (published.current) return;
    published.current = true;
    await onVerified(nextToken);
  }

  async function sendLinks() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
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
      if (signUp.id) await signUp.reset();
      const created = await signUp.create({
        emailAddress: draft.email,
        unsafeMetadata: { signupIntent: "parent" },
      });
      if (created.error) {
        setError(clerkErrorMessage(created.error, "Could not start email sign-up."));
        return;
      }
      if (signUp.missingFields?.includes("protect_check")) {
        setError("Complete the bot check, then try again.");
        return;
      }
      const verificationUrl = `${window.location.origin}/sign-up/verify?draft=${encodeURIComponent(saved.token)}`;
      const link = await signUp.verifications.sendEmailLink({ verificationUrl });
      const codeSend = await signUp.verifications.sendEmailCode();
      if (link.error && codeSend.error) {
        setError(clerkErrorMessage(link.error, "") || clerkErrorMessage(codeSend.error, "Could not send the email."));
        return;
      }
      setSent(true);
      void signUp.verifications.waitForEmailLinkVerification().then(async (result) => {
        if (result.error) return;
        if (signUp.status === "complete") {
          await signUp.finalize();
          await finishPublish(saved.token);
        }
      });
    } catch {
      setError("Could not send the email. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function verifyCode() {
    const nextCode = normalizeSignupVerificationCode(code);
    if (!signupVerificationCodeReady(nextCode) || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      if (!signUp) {
        setError("Sign-up is not ready yet. Try again in a moment.");
        return;
      }
      const verified = await signUp.verifications.verifyEmailCode({ code: nextCode });
      if (verified.error) {
        setError(clerkErrorMessage(verified.error, "That code did not work."));
        return;
      }
      if (signUp.status === "complete") {
        await signUp.finalize();
        await finishPublish(token);
        return;
      }
      setError("Enter the code from the email, or open the magic link.");
    } catch {
      setError("That code did not work. Try again.");
    } finally {
      setVerifying(false);
    }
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
      <div id="clerk-captcha" />
      {sent ? (
        <ParentSignupVerificationStep
          code={code}
          verifying={verifying}
          error={error}
          onCodeChange={setCode}
          onVerify={() => void verifyCode()}
        />
      ) : (
        <>
          <button
            type="button"
            className="btn gold draft-preview-cta"
            disabled={sending}
            onClick={() => void sendLinks()}
          >
            Email me a link and code
          </button>
          {error ? <p className="field-error">{error}</p> : null}
        </>
      )}
      <p>
        <button type="button" className="draft-skip" onClick={onBack}>
          Back to the card
        </button>
      </p>
    </main>
  );
}
