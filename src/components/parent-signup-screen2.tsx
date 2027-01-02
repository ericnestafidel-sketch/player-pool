"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { LegalDocument } from "@/components/legal-document";
import { formatLocation } from "@/lib/location";
import { formatPosition } from "@/lib/positions";
import { PICKUP_EVENT, PICKUP_LISTING_LABEL } from "@/lib/cooperstown-pickup";
import { LISTED_BY_NUMBER, VIDEO_IDENTIFY_WARNING } from "@/lib/safety-copy";
import {
  BASEBALL_POSITIONS,
  PLAYER_NUMBER_PLACEHOLDER,
  SCREEN1_LEVELS,
  SCREEN2_CTA,
  SCREEN2_PROGRESS,
  draftPositions,
  freeSpotsLine,
  lookingForLabel,
  verifiedFreeSpots,
  type ParentDraftScreen1,
} from "@/lib/parent-draft-screen1";
import {
  PREVIEW_CONSENT_SUMMARY,
  PREVIEW_PRIVACY_BULLETS,
  PREVIEW_TRUST_LINE,
  previewCountLine,
} from "@/lib/preview-match";

export function ParentSignupScreen2({
  draft,
  nearbyNeeds,
  pickupSpots = null,
  freeSpots,
  error,
  busy,
  showPublish = true,
  emailStep = null,
  onDraftChange,
  finishLater = null,
  termsSource = "",
  onEdit,
  onGuardian,
  onReview,
  onContinue,
}: {
  draft: ParentDraftScreen1;
  nearbyNeeds: number | null;
  pickupSpots?: number | null;
  freeSpots: number | null;
  error?: string | null;
  busy?: boolean;
  showPublish?: boolean;
  emailStep?: ReactNode;
  onDraftChange?: (patch: Partial<ParentDraftScreen1>) => void;
  finishLater?: ReactNode;
  termsSource?: string;
  onEdit: () => void;
  onGuardian: (agreed: boolean) => void;
  onReview: (agreed: boolean) => void;
  onContinue: () => void;
}) {
  const nearby = previewCountLine({
    listing: draft.listing,
    nearbyNeeds,
    pickupSpots,
    ageGroup: draft.ageGroup,
    position: draft.primaryPosition,
  });
  const spotsLeft = verifiedFreeSpots(freeSpots);
  const positions = draftPositions(draft);
  return (
    <main className="draft-preview">
      <h1>Here&apos;s the card coaches will see</h1>
      <p className="draft-preview-progress">{SCREEN2_PROGRESS}</p>
      <article className="card draft-coach-card">
        <h3>{PLAYER_NUMBER_PLACEHOLDER}</h3>
        <span
          className={
            draft.listing === PICKUP_EVENT &&
            (draft.lookingFor === "fill-in" ||
              draft.lookingFor === "sub" ||
              draft.lookingFor === "guest")
              ? "status-badge status-pickup"
              : "status-badge status-full"
          }
        >
          {lookingForLabel(draft.lookingFor)}
        </span>
        <p className="meta">
          {draft.ageGroup}
          {draft.level && draft.level !== "Not sure" ? ` · ${draft.level}` : ""}
        </p>
        <p className="meta">
          {formatLocation(draft.county, draft.state)}
          {draft.listing === PICKUP_EVENT ? ` · ${PICKUP_LISTING_LABEL}` : ""}
        </p>
        <div className="tags">
          {positions.map((position) => (
            <span className="tag" key={position}>
              {formatPosition(position)}
            </span>
          ))}
        </div>
        <p className="meta">No name, town, email, or phone is shown.</p>
        <p className="meta">{LISTED_BY_NUMBER}</p>
        <p className="meta">{VIDEO_IDENTIFY_WARNING}</p>
      </article>
      <p>
        <button type="button" className="draft-skip" onClick={onEdit}>
          Edit Screen 1
        </button>
      </p>
      {nearby ? <p className="draft-preview-lead draft-preview-match">{nearby}</p> : null}
      {spotsLeft == null ? null : <p className="draft-preview-lead">{freeSpotsLine(spotsLeft)}</p>}
      {onDraftChange && draft.listing !== PICKUP_EVENT ? (
        <details className="draft-preview-optional">
          <summary>Optional: extra positions and skill level</summary>
          <fieldset>
            <legend>Also plays</legend>
            <div className="draft-chip-row" role="group" aria-label="Also plays">
              {BASEBALL_POSITIONS.filter((position) => position !== draft.primaryPosition).map((position) => (
                <button
                  key={position}
                  type="button"
                  className={draft.alsoPlays.includes(position) ? "draft-chip is-on" : "draft-chip"}
                  aria-pressed={draft.alsoPlays.includes(position)}
                  aria-label={position}
                  onClick={() => {
                    const selected = draft.alsoPlays.includes(position)
                      ? draft.alsoPlays.filter((item) => item !== position)
                      : [...draft.alsoPlays, position];
                    onDraftChange({ alsoPlays: selected, alsoPlaysSkipped: selected.length === 0 });
                  }}
                >
                  {formatPosition(position)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Level</legend>
            <div className="draft-chip-row" role="group" aria-label="Level">
              {SCREEN1_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={draft.level === level ? "draft-chip is-on" : "draft-chip"}
                  aria-pressed={draft.level === level}
                  onClick={() =>
                    onDraftChange({
                      level: draft.level === level ? "" : level,
                      levelSkipped: draft.level === level,
                    })
                  }
                >
                  {level}
                </button>
              ))}
            </div>
          </fieldset>
        </details>
      ) : null}
      <section className="draft-preview-privacy" aria-labelledby="preview-privacy-heading">
        <h2 id="preview-privacy-heading">Privacy on this listing</h2>
        <ul>
          {PREVIEW_PRIVACY_BULLETS.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
        <p>
          <Link href="/privacy">Read the full Privacy Policy</Link>
        </p>
      </section>
      <section className="draft-preview-consent" aria-labelledby="preview-consent-heading">
        <h2 id="preview-consent-heading">What you are agreeing to</h2>
        <p>{PREVIEW_CONSENT_SUMMARY}</p>
        <details className="draft-preview-terms">
          <summary>Read the full terms</summary>
          {termsSource ? <LegalDocument source={termsSource} compact /> : (
            <p>
              The full agreement is the <Link href="/terms">Terms of Use</Link> and{" "}
              <Link href="/privacy">Privacy Policy</Link>.
            </p>
          )}
        </details>
      </section>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.guardianAgreed}
          onChange={(event) => onGuardian(event.target.checked)}
        />
        <span>
          I am 18 or older and this player&apos;s parent or legal guardian. I consent to Player Pool
          collecting, storing, and showing approved coaches the player information listed in the Privacy
          Policy (including birth year, county and state, stats, notes, and highlight-video links), and I
          agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
        </span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.reviewAgreed}
          onChange={(event) => onReview(event.target.checked)}
        />
        <span>
          I reviewed these details and any highlight video. I agree before this profile shows to
          approved coaches.
        </span>
      </label>
      {error ? <p className="field-error">{error}</p> : null}
      {showPublish ? (
        <>
          {draft.guardianAgreed ? finishLater : null}
          <div className="draft-preview-publish-bar">
            <p className="draft-preview-trust">{PREVIEW_TRUST_LINE}</p>
            <button
              type="button"
              className="btn gold draft-preview-cta draft-preview-publish"
              disabled={!draft.guardianAgreed || !draft.reviewAgreed || busy}
              onClick={onContinue}
            >
              {SCREEN2_CTA}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="draft-preview-trust">{PREVIEW_TRUST_LINE}</p>
          {emailStep}
        </>
      )}
    </main>
  );
}
