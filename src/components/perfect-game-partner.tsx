import Image from "next/image";

export const PERFECT_GAME_FEATURED_EVENTS_HREF =
  "https://www.perfectgame.org/Schedule/FeaturedEvents.aspx?fid=386";

export const PERFECT_GAME_SHARE_COPY =
  "Shared by Perfect Game with teams registered for its 2027 events";

/**
 * Homepage hero badge for the informal Perfect Game share. Copy stays factual:
 * Perfect Game shared Player Pool with teams registered for its 2027 events.
 * The logo file is a black PG monogram on solid white, so it sits on a white tile.
 * The whole badge is one Featured Events link.
 */
export function PerfectGamePartner() {
  return (
    <a
      className="hero-pg-badge"
      href={PERFECT_GAME_FEATURED_EVENTS_HREF}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="hero-pg-logo">
        <Image src="/images/pg-logo.webp" alt="Perfect Game" width={180} height={180} />
      </span>
      <span className="hero-pg-copy">{PERFECT_GAME_SHARE_COPY}</span>
    </a>
  );
}
