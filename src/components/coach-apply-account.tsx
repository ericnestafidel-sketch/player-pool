"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { isMetaInAppBrowser } from "@/lib/in-app-browser";
import { CoachSignupCodeHelp } from "@/components/coach-signup-code-help";

const FORM_WAIT_MS = 5000;

function clerkFormReady(root: ParentNode): boolean {
  return Boolean(
    root.querySelector(
      '.cl-signUp-root, .cl-rootBox, .cl-card, input[name="emailAddress"], input[name="identifier"], input[name="code"]',
    ),
  );
}

function emptySubscribe() {
  return () => {};
}

function readHref() {
  return window.location.href;
}

function readInApp() {
  return isMetaInAppBrowser(navigator.userAgent);
}

/** Never leave a bare Loading state. After ~5s, offer an open-in-browser path. */
export function CoachApplyAccount({ children }: { children: ReactNode }) {
  const href = useSyncExternalStore(emptySubscribe, readHref, () => "");
  const inApp = useSyncExternalStore(emptySubscribe, readInApp, () => false);
  const [showFallback, setShowFallback] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const root = document.querySelector(".coach-signup") ?? document.body;
    if (clerkFormReady(root)) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (clerkFormReady(root)) {
        setShowFallback(false);
        window.clearInterval(timer);
        return;
      }
      if (Date.now() - started >= FORM_WAIT_MS) setShowFallback(true);
    }, 250);
    const timeout = window.setTimeout(() => {
      if (!clerkFormReady(root)) setShowFallback(true);
    }, FORM_WAIT_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(timeout);
    };
  }, []);

  async function copyLink() {
    const value = href || window.location.href;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      {inApp ? (
        <p className="status-badge badge-warn coach-inapp-hint" role="status">
          This page works best in Chrome or Safari. Open it in your browser if the account form does not
          appear.
        </p>
      ) : null}
      <CoachSignupCodeHelp />
      {children}
      {showFallback ? (
        <div className="coach-form-fallback" role="status">
          <p>Form not loading? Open this page in your browser.</p>
          <p className="meta">{href || "https://player-pool.net/coach/apply"}</p>
          <button className="btn navy" type="button" onClick={() => void copyLink()}>
            {copied ? "Link copied" : "Copy link"}
          </button>
        </div>
      ) : null}
    </>
  );
}

export function CoachApplyLoading() {
  return (
    <main className="coach-signup">
      <div className="auth-wrap">
        <h1>Create a coach account</h1>
        <p className="lead">Loading the account form. Step 1 is this account. Step 2 is your team details.</p>
        <p className="meta">
          Form not loading? Open this page in your browser at player-pool.net/coach/apply.
        </p>
      </div>
    </main>
  );
}
