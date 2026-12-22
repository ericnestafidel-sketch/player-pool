"use client";

import type { ClipboardEvent, FormEvent } from "react";
import {
  normalizeSignupVerificationCode,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";

export function ParentSignupVerificationStep({
  code,
  verifying,
  error,
  onCodeChange,
  onVerify,
}: {
  code: string;
  verifying: boolean;
  error?: string | null;
  onCodeChange: (code: string) => void;
  onVerify: () => void;
}) {
  const ready = signupVerificationCodeReady(code);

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
      <p className="draft-preview-lead">
        Check your email for the magic link and the verification code. If Facebook opens the link in
        another browser, the saved draft still publishes.
      </p>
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
        Verify and publish
      </button>
      {error ? <p className="field-error">{error}</p> : null}
    </form>
  );
}
