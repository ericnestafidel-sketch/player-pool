import Image from "next/image";
import Link from "next/link";
import {
  PICKUP_DATES_LABEL,
  PICKUP_LANDING_PATH,
  PICKUP_LOGO_ALT,
  PICKUP_LOGO_SRC,
  pickupSpotsCopy,
} from "@/lib/cooperstown-pickup";

export function CooperstownPickupCard({ spotsLeft }: { spotsLeft: number }) {
  return (
    <section className="wrap pickup-card-wrap" id="cooperstown-pickup">
      <article className="pickup-card">
        <Image
          className="pickup-card-logo"
          src={PICKUP_LOGO_SRC}
          alt={PICKUP_LOGO_ALT}
          width={168}
          height={148}
        />
        <div className="pickup-card-copy">
          <p className="pickup-kicker">Cooperstown Pickup</p>
          <h2>Cooperstown Pickup · {PICKUP_DATES_LABEL}</h2>
          <p>
            12U Cooperstown weekend. {pickupSpotsCopy(spotsLeft)}. Parents can list from any U.S. state
            for this event only. Regular Player Pool listings stay in Indiana, Illinois, and Ohio.
          </p>
          <p>
            <Link className="btn navy" href={PICKUP_LANDING_PATH}>
              Apply
            </Link>
          </p>
        </div>
      </article>
    </section>
  );
}
