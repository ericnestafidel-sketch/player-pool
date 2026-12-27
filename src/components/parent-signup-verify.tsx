"use client";

import { useAuth, useClerk } from "@clerk/nextjs";
import { isEmailLinkError } from "@clerk/nextjs/errors";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadParentSignupDraft, publishParentSignup } from "@/app/(private)/sign-up/actions";
import {
  clearParentDraftScreen1,
  emptyParentDraftScreen1,
  readParentDraftScreen1,
  screen1IsComplete,
} from "@/lib/parent-draft-screen1";
import {
  PARENT_SIGNUP_VERIFY_FINISHING,
  parentSignupEmailLinkRecovery,
  parentSignupHasEmailLinkStatus,
  parentSignupResumeHref,
} from "@/lib/parent-signup-verify";

export function ParentSignupVerify({ token, signedIn }: { token: string; signedIn: boolean }) {
  const router = useRouter();
  const clerk = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [message, setMessage] = useState(PARENT_SIGNUP_VERIFY_FINISHING);
  const [needsResume, setNeedsResume] = useState(false);
  const linkAttempted = useRef(false);
  const ready = signedIn || (isLoaded && isSignedIn);
  const resumeHref = parentSignupResumeHref(token);

  useEffect(() => {
    let cancelled = false;

    async function publish() {
      const local = readParentDraftScreen1(window.localStorage);
      const server = token ? await loadParentSignupDraft(token) : await loadParentSignupDraft();
      const draft = screen1IsComplete(local) ? local : (server ?? emptyParentDraftScreen1());
      const result = await publishParentSignup({
        draft: {
          ...draft,
          guardianAgreed: draft.guardianAgreed || server?.guardianAgreed === true,
          reviewAgreed: draft.reviewAgreed || server?.reviewAgreed === true,
        },
        token,
      });
      if (cancelled) return;
      if (!result.ok) {
        setMessage(result.error);
        setNeedsResume(true);
        return;
      }
      clearParentDraftScreen1(window.localStorage);
      router.replace(`/sign-up/listed?player=${encodeURIComponent(result.playerId)}`);
    }

    async function finish() {
      if (!isLoaded && !signedIn) return;
      if (ready) {
        await publish();
        return;
      }
      if (!clerk.loaded) return;
      const search = window.location.search;
      const status = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(
        "__clerk_status",
      );
      if (!parentSignupHasEmailLinkStatus(search)) {
        setMessage(parentSignupEmailLinkRecovery(status));
        setNeedsResume(true);
        return;
      }
      if (linkAttempted.current) return;
      linkAttempted.current = true;
      if (status === "client_mismatch" || status === "expired" || status === "failed") {
        setMessage(parentSignupEmailLinkRecovery(status));
        setNeedsResume(true);
        return;
      }
      try {
        await clerk.handleEmailLinkVerification({
          redirectUrl: window.location.href,
          redirectUrlComplete: window.location.href,
          onVerifiedOnOtherDevice: () => {
            if (cancelled) return;
            setMessage(parentSignupEmailLinkRecovery("client_mismatch"));
            setNeedsResume(true);
          },
        });
        if (cancelled) return;
        if (!clerk.session) {
          setMessage(parentSignupEmailLinkRecovery(status));
          setNeedsResume(true);
        }
      } catch (error) {
        if (cancelled) return;
        const code = error instanceof Error && isEmailLinkError(error) ? error.code : status;
        setMessage(parentSignupEmailLinkRecovery(code));
        setNeedsResume(true);
      }
    }

    void finish();
    return () => {
      cancelled = true;
    };
  }, [clerk, clerk.loaded, isLoaded, ready, router, signedIn, token]);

  return (
    <main className="draft-preview">
      <h1>Almost done</h1>
      <p>{message}</p>
      {needsResume ? (
        <p>
          <a href={resumeHref}>Back to sign-up to enter a fresh code</a>
        </p>
      ) : null}
    </main>
  );
}
