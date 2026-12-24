"use client";

import { useState } from "react";
import { startCheckout } from "@/app/(private)/parent/checkout/actions";
import { formatUsd, seasonPlan, yearlyPlan } from "@/lib/pricing";
import { formatIndianaDate, listingWindow, refundDeadline, type SeasonOffer } from "@/lib/seasons";

export function CheckoutForm({
  players,
  offers,
  defaultPlayer,
  paidOpen,
}: {
  players: { id: string; label: string }[];
  offers: SeasonOffer[];
  defaultPlayer: string;
  paidOpen: boolean;
}) {
  const [start, setStart] = useState(offers[0]?.seasonCode ?? "");
  const [plan, setPlan] = useState<"season" | "yearly">("season");
  const offer = offers.find((item) => item.seasonCode === start) ?? offers[0];
  if (!offer) return null;
  const now = new Date();
  const window = listingWindow(offer.seasonCode, plan, now);
  const total = plan === "season" ? seasonPlan.amountCents : yearlyPlan.amountCents;
  const refundBy = window ? refundDeadline(now, window.endsAt) : null;
  return (
    <form action={startCheckout} className="section-card">
      <h1>Checkout</h1>
      <label htmlFor="playerId">Player</label>
      <select id="playerId" name="playerId" required defaultValue={defaultPlayer}>
        {players.map((player) => (
          <option key={player.id} value={player.id}>
            {player.label}
          </option>
        ))}
      </select>
      <fieldset className="field">
        <legend>Selected season</legend>
        {offers.map((item, index) => (
          <label className="check" key={item.seasonCode}>
            <input
              type="radio"
              name="startSeason"
              value={item.seasonCode}
              checked={start === item.seasonCode}
              onChange={() => setStart(item.seasonCode)}
              required
            />
            <span>
              {index === 0 ? "Current" : "Next"}: {item.rangeLabel}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="field">
        <legend>Plan</legend>
        <label className="check">
          <input
            type="radio"
            name="plan"
            value="season"
            checked={plan === "season"}
            onChange={() => setPlan("season")}
          />
          <span>
            Rest of the selected season · {formatUsd(seasonPlan.amountCents)} per player
          </span>
        </label>
        <label className="check">
          <input
            type="radio"
            name="plan"
            value="yearly"
            checked={plan === "yearly"}
            onChange={() => setPlan("yearly")}
          />
          <span>12 months from activation · {formatUsd(yearlyPlan.amountCents)} per player</span>
        </label>
      </fieldset>
      {window ? (
        <dl className="meta">
          <div>
            <dt>Start date</dt>
            <dd>{formatIndianaDate(window.startsAt)}</dd>
          </div>
          <div>
            <dt>End date</dt>
            <dd>{formatIndianaDate(new Date(window.endsAt.getTime() - 60_000))}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{formatUsd(total)}, one-time Stripe payment</dd>
          </div>
          <div>
            <dt>Refund deadline</dt>
            <dd>
              {refundBy ? formatIndianaDate(refundBy) : "—"}. Full refund if requested by the earlier of
              15 days after payment or listing end. Coach views, pausing, and deleting do not change
              that.
            </dd>
          </div>
        </dl>
      ) : null}
      <p className="meta">
        Player Pool memberships do not auto-renew. You pay once for the season or period you choose
        and are never charged again unless you choose to.
      </p>
      <p className="meta">The Stripe receipt stays separate from the player profile.</p>
      {paidOpen ? (
        <button className="btn gold" type="submit">
          Continue to Stripe
        </button>
      ) : (
        <p className="lead">Paid listings are not open yet. No checkout is needed during the free launch.</p>
      )}
    </form>
  );
}
