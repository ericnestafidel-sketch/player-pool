import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { FunnelBeacon } from "@/components/funnel-beacon";
import {
  PICKUP_AGE,
  PICKUP_DATES_LABEL,
  PICKUP_FUNNEL_STEP,
  PICKUP_LOGO_ALT,
  PICKUP_LOGO_SRC,
  PICKUP_TEAM_CREDIT,
  pickupSignupHref,
  pickupSpotsCopy,
} from "@/lib/cooperstown-pickup";
import { livePickupSpotsLeft } from "@/lib/cooperstown-pickup-store";
import { publicMetadata } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: "Cooperstown Pickup July 14-20",
  description:
    "Cooperstown Pickup Team for July 14-20, 2027. 12U. Parents list by Player #, county, and state. No names or contact details.",
  path: "/pickup/cooperstown-july14",
});

export const instant = false;

export default async function CooperstownPickupPage() {
  await connection();
  const spotsLeft = await livePickupSpotsLeft();
  return (
    <main className="wrap pickup-landing">
      <FunnelBeacon audience="parent" event="start" step={PICKUP_FUNNEL_STEP} />
      <Image
        className="pickup-landing-logo"
        src={PICKUP_LOGO_SRC}
        alt={PICKUP_LOGO_ALT}
        width={280}
        height={246}
        priority
      />
      <p className="pickup-kicker">Cooperstown Pickup</p>
      <h1>Cooperstown Pickup Team · {PICKUP_DATES_LABEL}</h1>
      <p className="lead">
        {PICKUP_AGE} Cooperstown, {PICKUP_DATES_LABEL}. {pickupSpotsCopy(spotsLeft)}.
      </p>
      <p>
        This special listing is for {PICKUP_TEAM_CREDIT}, used with permission. Players stay listed by
        number. The public page never shows a player name, photo, email, or phone.
      </p>
      <p>
        Choosing Cooperstown Pickup Team July 14-20 lets a parent list from any U.S. state and county.
        Regular Player Pool listings stay in Indiana, Illinois, and Ohio.
      </p>
      <p>
        <Link className="btn navy" href={pickupSignupHref()}>
          Apply
        </Link>
      </p>
    </main>
  );
}
