import Link from "next/link";
import { BUSINESS_COPYRIGHT, BUSINESS_LEGAL_NAME } from "@/lib/brand";
import { supportEmail } from "@/lib/legal";

export function SiteFooter() {
  const email = supportEmail();
  return (
    <footer>
      <p>Built by a youth travel coach · {BUSINESS_LEGAL_NAME}</p>
      <p>
        <Link href="/coaches">Coaches</Link>
        <Link href="/pricing">Pricing</Link>
        <a href="https://hoosier-diamond-directory.vercel.app/tournaments.html" target="_blank" rel="noopener">
          Find 2027 Indiana tournaments
        </a>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/terms#refunds">Refunds</Link>
        <Link href="/conduct">Coach Code of Conduct</Link>
      </p>
      <p>
        <a href={`mailto:${email}`}>{email}</a>
        {" · "}
        <Link href="/contact">Contact</Link>
      </p>
      <p>© 2026 {BUSINESS_COPYRIGHT}</p>
    </footer>
  );
}
