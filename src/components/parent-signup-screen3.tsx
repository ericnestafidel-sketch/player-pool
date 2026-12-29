"use client";

import { useSignUp } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { SCREEN3_HEADLINE, SCREEN3_PROGRESS, type ParentDraftScreen1 } from "@/lib/parent-draft-screen1";
import {
  normalizeSignupVerificationCode,
  signupCodeResendReady,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";
import { saveParentSignupEmailDraft } from "@/app/(private)/sign-up/actions";

export function ParentSignupScreen3({
  draft,
  clerkReady,
  embedded = false,
  onDraftChange,
  onVerified,
  onBack,
}: {
  draft: ParentDraftScreen1;
  clerkReady: boolean;
  embedded?: boolean;
  onDraftChange: (patch: Partial<ParentDraftScreen1>) => void;
  onVerified: (token: string) => Promise<void>;
  onBack: () => void;
}) {
  if (!clerkReady) {
    const blocked = (
      <>
        {embedded ? null : <h1>{SCREEN3_HEADLINE}</h1>}
        {embedded ? null : <p className="draft-preview-progress">{SCREEN3_PROGRESS}</p>}
        <p className="lead">Accounts need Clerk keys before anyone can sign up.</p>
        {embedded ? null : (
          <button type="button" className="draft-skip" onClick={onBack}>
            Back to the card
          </button>
        )}
      </>
    );
    return embedded ? <div className="draft-preview-email">{blocked}</div> : <main className="draft-preview">{blocked}</main>;
  }
  return (
    <ClerkScreen3
      draft={draft}
      embedded={embedded}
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
  embedded,
  onDraftChange,
  onVerified,
  onBack,
}: {
  draft: ParentDraftScreen1;
  embedded: boolean;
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
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [resendSentAt, setResendSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const published = useRef(false);

  useEffect(() => {
    if (!sent) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sent]);

  async function finishPublish(nextToken: string) {
    if (published.current) return;
    published.current = true;
    await onVerified(nextToken);
  }

  async function sendCode(options?: { resend?: boolean }) {
    if (sending || resending) return;
    if (options?.resend && !signupCodeResendReady(resendSentAt)) return;
    if (options?.resend) setResending(true);
    else setSending(true);
    setError(null);
    setResent(false);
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
      if (!options?.resend || !signUp.id) {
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
      }
      const codeSend = await signUp.verifications.sendEmailCode();
      if (codeSend.error) {
        setError(clerkErrorMessage(codeSend.error, "Could not send the email."));
        return;
      }
      const sentAt = Date.now();
      setResendSentAt(sentAt);
      setNow(sentAt);
      setSent(true);
      if (options?.resend) setResent(true);
    } catch {
      setError("Could not send the email. Try again.");
    } finally {
      setSending(false);
      setResending(false);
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
      setError("Enter the 6-digit code from the email.");
    } catch {
      setError("That code did not work. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  function changeEmail() {
    setSent(false);
    setCode("");
    setError(null);
    setResent(false);
    setResendSentAt(0);
    if (signUp?.id) void signUp.reset();
  }

  const body = (
    <>
      {embedded ? null : <h1>{SCREEN3_HEADLINE}</h1>}
      {embedded ? null : <p className="draft-preview-progress">{SCREEN3_PROGRESS}</p>}
      <p className="draft-preview-lead">
        We&apos;ll email a 6-digit verification code. No password required. You can add a password
        later in your account if you want one.
      </p>
      <label htmlFor="signup-email">Email</label>
      <input
        id="signup-email"
        type="email"
        autoComplete="email"
        value={draft.email}
        readOnly={sent}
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
          resending={resending}
          resent={resent}
          resendSentAt={resendSentAt}
          now={now}
          onCodeChange={setCode}
          onVerify={() => void verifyCode()}
          onResend={() => void sendCode({ resend: true })}
          onChangeEmail={changeEmail}
        />
      ) : (
        <>
          <button
            type="button"
            className="btn gold draft-preview-cta"
            disabled={sending}
            onClick={() => void sendCode()}
          >
            Email me a code
          </button>
          {error ? <p className="field-error">{error}</p> : null}
        </>
      )}
      {embedded ? null : (
        <p>
          <button type="button" className="draft-skip" onClick={onBack}>
            Back to the card
          </button>
        </p>
      )}
    </>
  );
  return embedded ? <div className="draft-preview-email">{body}</div> : <main className="draft-preview">{body}</main>;
}
