const DIRECTORY = "https://hoosier-diamond-directory.vercel.app";

export const TOURNAMENT_LINKS = [
  { label: "Indiana", href: DIRECTORY + "/tournaments.html" },
  { label: "Illinois", href: DIRECTORY + "/illinois-tournaments.html" },
  { label: "Ohio", href: DIRECTORY + "/ohio-tournaments.html" },
] as const;

/** "Find a tournament" label with Indiana, Illinois, and Ohio links. Used in the header and footer. */
export function TournamentLinks() {
  return (
    <span className="tournament-links">
      <span className="tournament-links-label">Find a tournament:</span>
      {TOURNAMENT_LINKS.map((link) => (
        <a key={link.label} href={link.href} target="_blank" rel="noopener">
          {link.label}
        </a>
      ))}
    </span>
  );
}
