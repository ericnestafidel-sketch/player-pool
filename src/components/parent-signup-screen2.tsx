"use client";

import Link from "next/link";
import { formatLocation } from "@/lib/location";
import { formatPosition } from "@/lib/positions";
import { PICKUP_EVENT, PICKUP_LISTING_LABEL } from "@/lib/cooperstown-pickup";
import { LISTED_BY_NUMBER, VIDEO_IDENTIFY_WARNING } from "@/lib/safety-copy";
import {
  PLAYER_NUMBER_PLACEHOLDER,
  SCREEN2_CTA,
  SCREEN2_PROGRESS,
  draftPositions,
  freeSpotsLine,
  lookingForLabel,
  nearbyNeedsLine,
  verifiedFreeSpots,
  type ParentDraftScreen1,
} from "@/lib/parent-draft-screen1";

export function ParentSignupScreen2({
  draft,
  nearbyNeeds,
  freeSpots,
  error,
  busy,
  onEdit,
  onGuardian,
  onReview,
  onContinue,
}: {
  draft: ParentDraftScreen1;
  nearbyNeeds: number | null;
  freeSpots: number | null;
  error?: string | null;
  busy?: boolean;
  onEdit: () => void;
  onGuardian: (agreed: boolean) => void;
  onReview: (agreed: boolean) => void;
  onContinue: () => void;
}) {
  const nearby = nearbyNeeds == null ? null : nearbyNeedsLine(nearbyNeeds, draft.ageGroup);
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
      {nearby ? <p className="draft-preview-lead">{nearby}</p> : null}
      {spotsLeft == null ? null : <p className="draft-preview-lead">{freeSpotsLine(spotsLeft)}</p>}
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
      <button
        type="button"
        className="btn gold draft-preview-cta"
        disabled={!draft.guardianAgreed || !draft.reviewAgreed || busy}
        onClick={onContinue}
      >
        {SCREEN2_CTA}
      </button>
    </main>
  );
}
