import type { ReactNode } from "react";
import Link from "next/link";
import { BUSINESS_COPYRIGHT, BUSINESS_LEGAL_NAME } from "@/lib/brand";
import { supportEmail } from "@/lib/legal";
import { TournamentLinks } from "@/components/tournament-links";

export function SiteFooter({ metro }: { metro?: ReactNode }) {
  const email = supportEmail();
  return (
    <footer>
      <p className="footer-slogan">Need a player? Need a team? Player Pool&apos;s got you.</p>
      <p>Built by a youth travel coach · {BUSINESS_LEGAL_NAME}</p>
      {metro}
      <p className="footer-links">
        <Link href="/coaches">Coaches</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/indianapolis-12u">Indianapolis 12U</Link>
        <Link href="/chicago-12u">Chicago 12U</Link>
        <Link href="/cincinnati-12u">Cincinnati 12U</Link>
        <Link href="/guest-players">Guest Players</Link>
        <Link href="/request-metro">Outside IN, IL, or OH? Request your area</Link>
        <TournamentLinks />
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/terms#refunds">Refunds</Link>
        <Link href="/conduct">Coach Code of Conduct</Link>
      </p>
      <p className="footer-links">
        <a href={`mailto:${email}`}>{email}</a>
        {" · "}
        <Link href="/contact">Contact</Link>
      </p>
      <p>© 2026 {BUSINESS_COPYRIGHT}</p>
    </footer>
  );
}
