import Image from "next/image";

export const PERFECT_GAME_FEATURED_EVENTS_HREF =
  "https://www.perfectgame.org/Schedule/FeaturedEvents.aspx?fid=386";

/**
 * Small homepage note for the informal Perfect Game share. Copy stays factual:
 * Perfect Game shared Player Pool with teams and allowed the logo and Featured Events link.
 * The logo file is a black PG monogram on solid white, so it sits on a white card.
 */
export function PerfectGamePartner() {
  return (
    <section className="pg-partner" aria-label="Shared with Perfect Game teams">
      <div className="pg-partner-card">
        <a
          className="pg-partner-logo"
          href={PERFECT_GAME_FEATURED_EVENTS_HREF}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            src="/images/pg-logo.webp"
            alt="Perfect Game"
            width={96}
            height={96}
          />
        </a>
        <div className="pg-partner-copy">
          <p>Shared with Perfect Game teams</p>
          <a href={PERFECT_GAME_FEATURED_EVENTS_HREF} target="_blank" rel="noopener noreferrer">
            Perfect Game Featured Events
          </a>
        </div>
      </div>
    </section>
  );
}
