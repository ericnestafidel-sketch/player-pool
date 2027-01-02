import type { ReactNode } from "react";
import Link from "next/link";
import { supportEmail } from "@/lib/legal";
import { TournamentLinks } from "@/components/tournament-links";

export function SiteFooter({ metro }: { metro?: ReactNode }) {
  const email = supportEmail();
  return (
    <footer>
      <p className="footer-slogan">Need a player? Need a team? Player Pool&apos;s got you.</p>
      <p className="footer-brand">Player Pool · Indiana, Illinois, and Ohio</p>
      {metro}
      <nav className="footer-links" aria-label="Site">
        <Link href="/coaches">Coaches</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/indianapolis-12u">Indianapolis 12U</Link>
        <Link href="/chicago-12u">Chicago 12U</Link>
        <Link href="/cincinnati-12u">Cincinnati 12U</Link>
        <Link href="/guest-players">Guest Players</Link>
        <Link href="/request-metro">Outside IN, IL, or OH? Request your area</Link>
        <TournamentLinks />
      </nav>
      <nav className="footer-links footer-legal" aria-label="Legal">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/terms#refunds">Refunds</Link>
        <Link href="/conduct">Coach Code of Conduct</Link>
      </nav>
      <p className="footer-links footer-contact">
        <a href={`mailto:${email}`}>{email}</a>
        <Link href="/contact">Contact</Link>
      </p>
      <p className="footer-copy">© 2026 Player Pool</p>
    </footer>
  );
}
