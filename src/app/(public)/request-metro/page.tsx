import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestMetroSection, metroFormStatus } from "@/components/request-metro";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: "Request your metro",
  description:
    "Player Pool is open in Indiana, Illinois, and Ohio. Request your metro. A metro opens at 25 coach requests or 50 parent requests.",
  path: "/request-metro",
});

export default function RequestMetroPage({
  searchParams,
}: {
  searchParams: Promise<{ metro?: string }>;
}) {
  return (
    <Suspense fallback={<main className="wrap">Loading…</main>}>
      <RequestMetro searchParams={searchParams} />
    </Suspense>
  );
}

async function RequestMetro({ searchParams }: { searchParams: Promise<{ metro?: string }> }) {
  await connection();
  const params = await searchParams;
  return (
    <main className="wrap">
      <BreadcrumbJsonLd path="/request-metro" />
      <h1 className="sr-only">Request your metro</h1>
      <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-page-heading" />
    </main>
  );
}
