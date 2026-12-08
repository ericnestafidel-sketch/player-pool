"use client";

import { rememberHeardAbout } from "@/app/(private)/sign-up/heard-about-actions";
import { HEARD_ABOUT_OPTIONS } from "@/lib/signup-source";

/** Optional question on the parent sign-up page. Saves to a first-party cookie as soon as it changes. */
export function HeardAboutCookieForm({ saved }: { saved: string | null }) {
  return (
    <form action={rememberHeardAbout} className="heard-about-form">
      <p className="heard-about">
        <label htmlFor="heardAboutSignup">How did you hear about us? (optional)</label>
        <select
          id="heardAboutSignup"
          name="heardAbout"
          defaultValue={saved ?? ""}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          <option value="">Choose one</option>
          {HEARD_ABOUT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </p>
      <noscript>
        <button className="btn btn-outline btn-sm" type="submit">
          Save answer
        </button>
      </noscript>
    </form>
  );
}
