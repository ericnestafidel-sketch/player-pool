"use client";

import type { ClipboardEvent, FormEvent } from "react";
import {
  normalizeSignupVerificationCode,
  signupCodeResendWaitSeconds,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";

export function ParentSignupVerificationStep({
  code,
  verifying,
  error,
  resending = false,
  resent = false,
  resendSentAt = 0,
  now = 0,
  onCodeChange,
  onVerify,
  onResend,
  onChangeEmail,
  submitLabel = "Verify and publish",
  lead = "Enter the 6-digit code from your email. No password is required.",
  spamHelp = "If you don't see the email within a minute, check your spam or promotions folder.",
  extraHelp,
}: {
  code: string;
  verifying: boolean;
  error?: string | null;
  resending?: boolean;
  resent?: boolean;
  resendSentAt?: number;
  now?: number;
  onCodeChange: (code: string) => void;
  onVerify: () => void;
  onResend?: () => void;
  onChangeEmail?: () => void;
  submitLabel?: string;
  lead?: string;
  spamHelp?: string;
  extraHelp?: string;
}) {
  const ready = signupVerificationCodeReady(code);
  const waitSeconds = signupCodeResendWaitSeconds(resendSentAt, now);
  const resendLocked = resending || waitSeconds > 0;

  function applyCode(value: string) {
    onCodeChange(normalizeSignupVerificationCode(value));
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) return;
    event.preventDefault();
    applyCode(pasted);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || verifying) return;
    onVerify();
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="draft-preview-lead">{lead}</p>
      <p className="draft-verify-help">{spamHelp}</p>
      {extraHelp ? (
        <p className="meta coach-code-help" role="note">
          {extraHelp}
        </p>
      ) : null}
      <label htmlFor="signup-code">Verification code</label>
      <input
        id="signup-code"
        name="one-time-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoCorrect="off"
        spellCheck={false}
        maxLength={12}
        value={code}
        onChange={(event) => applyCode(event.target.value)}
        onInput={(event) => applyCode(event.currentTarget.value)}
        onPaste={onPaste}
      />
      <button type="submit" className="btn gold draft-preview-cta" disabled={!ready || verifying}>
        {submitLabel}
      </button>
      {resent ? (
        <p className="draft-preview-note" role="status">
          We sent a new code.
        </p>
      ) : null}
      <div className="draft-verify-actions">
        {onResend ? (
          <button
            type="button"
            className="draft-skip"
            disabled={resendLocked || verifying}
            onClick={onResend}
          >
            {resending
              ? "Sending a new code…"
              : waitSeconds > 0
                ? `Resend code in ${waitSeconds}s`
                : "Resend code"}
          </button>
        ) : null}
        {onChangeEmail ? (
          <button type="button" className="draft-skip" disabled={verifying} onClick={onChangeEmail}>
            Change email
          </button>
        ) : null}
      </div>
      {error ? <p className="field-error">{error}</p> : null}
    </form>
  );
}
