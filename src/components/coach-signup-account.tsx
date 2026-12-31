"use client";

import { useSignUp } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ParentSignupVerificationStep } from "@/components/parent-signup-verification-step";
import { postFunnelBeacon } from "@/lib/funnel-beacon-client";
import {
  COACH_SIGNUP_CODE_HELP,
  COACH_SIGNUP_CODE_STAY,
  COACH_SIGNUP_EMAIL_LINK_RECOVERY,
  coachSignupRateLimitMessage,
  isClerkRateLimitMessage,
} from "@/lib/coach-signup-code";
import {
  normalizeSignupVerificationCode,
  signupCodeResendReady,
  signupVerificationCodeReady,
} from "@/lib/parent-signup-code";

function clerkErrorMessage(
  error: { message?: string; code?: string; longMessage?: string } | null | undefined,
  fallback: string,
  googleShown: boolean,
): string {
  if (error?.code === "protect_check_execution_failed" || error?.code === "protect_check_script_load_failed") {
    return "The bot check did not finish. Try again.";
  }
  const text = error?.longMessage || error?.message || fallback;
  if (isClerkRateLimitMessage(text) || isClerkRateLimitMessage(error?.code)) {
    return coachSignupRateLimitMessage(googleShown);
  }
  if (error?.code === "form_identifier_exists" || /already (?:exists|been taken)|identifier.?exists/i.test(text)) {
    return "That email already has an account. Sign in instead.";
  }
  if (/email.?code|verification.?strategy|not a valid strategy/i.test(text)) {
    return "Email codes are not available on this account system yet. Use Continue with Google, or try again later.";
  }
  return text;
}

function emailLooksReady(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function CoachSignupAccount({
  applyPath,
  ssoCallbackPath,
  leftoverEmailLink = false,
}: {
  applyPath: string;
  ssoCallbackPath: string;
  leftoverEmailLink?: boolean;
}) {
  const { signUp } = useSignUp();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resendSentAt, setResendSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!sent) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sent]);

  function markAccountStart() {
    postFunnelBeacon("coach", "account_start", "account");
  }

  async function finishAccount() {
    if (!signUp) {
      setError("Sign-up is not ready yet. Try again in a moment.");
      return;
    }
    const finalized = await signUp.finalize();
    if (finalized.error) {
      setError(clerkErrorMessage(finalized.error, "Could not finish creating the account.", true));
      return;
    }
    window.location.assign(applyPath);
  }

  async function sendCode(options?: { resend?: boolean }) {
    if (sending || resending) return;
    if (options?.resend && !signupCodeResendReady(resendSentAt)) return;
    const nextEmail = email.trim();
    if (!emailLooksReady(nextEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (options?.resend) setResending(true);
    else setSending(true);
    setError(null);
    setResent(false);
    try {
      if (!signUp) {
        setError("Sign-up is not ready yet. Try again in a moment.");
        return;
      }
      if (!options?.resend || !signUp.id) {
        if (signUp.id) await signUp.reset();
        const created = await signUp.create({
          emailAddress: nextEmail,
          unsafeMetadata: { signupIntent: "coach" },
        });
        if (created.error) {
          setError(clerkErrorMessage(created.error, "Could not start email sign-up.", true));
          return;
        }
        if (signUp.missingFields?.includes("protect_check")) {
          setError("Complete the bot check, then try again.");
          return;
        }
        if (signUp.status === "complete") {
          markAccountStart();
          await finishAccount();
          return;
        }
      }
      const codeSend = await signUp.verifications.sendEmailCode();
      if (codeSend.error) {
        setError(clerkErrorMessage(codeSend.error, "Could not send the email.", true));
        return;
      }
      markAccountStart();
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
        setError(clerkErrorMessage(verified.error, "That code did not work.", true));
        return;
      }
      if (signUp.status === "complete") {
        await finishAccount();
        return;
      }
      setError("Enter the 6-digit code from the email.");
    } catch {
      setError("That code did not work. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function continueWithGoogle() {
    if (googleBusy) return;
    setGoogleBusy(true);
    setError(null);
    try {
      if (!signUp) {
        setError("Sign-up is not ready yet. Try again in a moment.");
        return;
      }
      markAccountStart();
      const started = await signUp.sso({
        strategy: "oauth_google",
        redirectUrl: applyPath,
        redirectCallbackUrl: ssoCallbackPath,
        unsafeMetadata: { signupIntent: "coach" },
      });
      if (started.error) {
        setError(clerkErrorMessage(started.error, "Could not continue with Google.", true));
      }
    } catch {
      setError("Could not continue with Google. Try again.");
    } finally {
      setGoogleBusy(false);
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

  return (
    <div className="coach-account-form">
      {leftoverEmailLink ? (
        <p className="status-badge badge-warn" role="status">
          {COACH_SIGNUP_EMAIL_LINK_RECOVERY}
        </p>
      ) : null}
      <p className="lead">
        We&apos;ll email a 6-digit verification code. Stay on this page. No password required.
      </p>
      <label htmlFor="coach-signup-email">Email</label>
      <input
        id="coach-signup-email"
        name="emailAddress"
        type="email"
        autoComplete="email"
        value={email}
        readOnly={sent}
        onChange={(event) => setEmail(event.target.value)}
      />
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
          submitLabel="Verify and continue"
          lead={COACH_SIGNUP_CODE_STAY}
          extraHelp={COACH_SIGNUP_CODE_HELP}
          onCodeChange={setCode}
          onVerify={() => void verifyCode()}
          onResend={() => void sendCode({ resend: true })}
          onChangeEmail={changeEmail}
        />
      ) : (
        <>
          <button
            type="button"
            className="btn gold"
            disabled={sending}
            onClick={() => void sendCode()}
          >
            Email me a code
          </button>
          {error ? <p className="field-error">{error}</p> : null}
        </>
      )}
      <p className="coach-account-or">or</p>
      <button
        type="button"
        className="btn navy"
        disabled={googleBusy || verifying}
        onClick={() => void continueWithGoogle()}
      >
        Continue with Google
      </button>
      <p className="meta">
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
    </div>
  );
}
