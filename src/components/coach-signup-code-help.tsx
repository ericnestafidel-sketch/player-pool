"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  COACH_SIGNUP_CODE_HELP,
  coachSignupRateLimitMessage,
  isClerkRateLimitMessage,
  isCoachEmailCodeStep,
  pageShowsGoogleSignIn,
} from "@/lib/coach-signup-code";

function rewriteRateLimitErrors(root: HTMLElement, googleShown: boolean) {
  const message = coachSignupRateLimitMessage(googleShown);
  const nodes = root.querySelectorAll<HTMLElement>(
    ".cl-formFieldErrorText, .cl-alertText, .cl-formFieldError, [data-localization-key*='error'], p, span, div",
  );
  for (const node of nodes) {
    if (node.childElementCount > 0) continue;
    const text = node.textContent ?? "";
    if (!isClerkRateLimitMessage(text)) continue;
    if (text === message) continue;
    node.textContent = message;
  }
}

/** Help on the Clerk email-code step, plus a friendlier too-many-codes error. */
export function CoachSignupCodeHelp() {
  const pathname = usePathname() || "/coach/apply";
  const [onCodeStep, setOnCodeStep] = useState(() => isCoachEmailCodeStep(pathname));
  const [rateLimit, setRateLimit] = useState<string | null>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".coach-signup") ?? document.body;
    const sync = () => {
      const googleShown = pageShowsGoogleSignIn(root);
      setOnCodeStep(isCoachEmailCodeStep(pathname, root.textContent ?? ""));
      rewriteRateLimitErrors(root, googleShown);
      const errorText = [...root.querySelectorAll(".cl-formFieldErrorText, .cl-alertText")]
        .map((node) => node.textContent ?? "")
        .join(" ");
      setRateLimit(isClerkRateLimitMessage(errorText) ? coachSignupRateLimitMessage(googleShown) : null);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <>
      {onCodeStep ? (
        <p className="meta coach-code-help" role="note">
          {COACH_SIGNUP_CODE_HELP}
        </p>
      ) : null}
      {rateLimit ? (
        <p className="field-error coach-code-rate-limit" role="alert">
          {rateLimit}
        </p>
      ) : null}
    </>
  );
}
