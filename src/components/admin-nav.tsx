import Link from "next/link";

function Links() {
  return (
    <>
      <Link href="/admin">Admin</Link>
      <Link href="/admin/affiliates">Affiliates</Link>
      <Link href="/admin/funnel">Funnel</Link>
      <Link href="/admin/attribution">Attribution</Link>
      <Link href="/admin/referrals">Referrals</Link>
      <Link href="/admin/contacts">Contacts</Link>
      <Link href="/admin/email-health">Email health</Link>
      <Link href="/admin/metros">Metro requests</Link>
      <Link href="/parent">Parent view</Link>
      <Link href="/coach/search">Coach search preview</Link>
    </>
  );
}

export function AdminNav({ tone = "page" }: { tone?: "header" | "page" }) {
  if (tone === "header") return <Links />;
  return (
    <nav className="admin-nav" aria-label="Admin">
      <Links />
    </nav>
  );
}
