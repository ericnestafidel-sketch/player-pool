"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadParentSignupDraft, publishParentSignup } from "@/app/(private)/sign-up/actions";
import {
  clearParentDraftScreen1,
  emptyParentDraftScreen1,
  readParentDraftScreen1,
  screen1IsComplete,
} from "@/lib/parent-draft-screen1";

export function ParentSignupVerify({ token, signedIn }: { token: string; signedIn: boolean }) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const [message, setMessage] = useState("Finishing your listing…");
  const ready = signedIn || (isLoaded && isSignedIn);

  useEffect(() => {
    let cancelled = false;
    async function finish() {
      if (!isLoaded && !signedIn) return;
      if (!ready) {
        setMessage("Open the magic link, or go back and enter the verification code.");
        return;
      }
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
        return;
      }
      clearParentDraftScreen1(window.localStorage);
      router.replace(`/sign-up/listed?player=${encodeURIComponent(result.playerId)}`);
    }
    void finish();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, ready, router, signedIn, token]);

  return (
    <main className="draft-preview">
      <h1>Almost done</h1>
      <p>{message}</p>
      {!ready ? (
        <p>
          <a href={`/sign-up${token ? `?draft=${encodeURIComponent(token)}` : ""}`}>Back to sign-up</a>
        </p>
      ) : null}
    </main>
  );
}
