import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestMetroSection, metroFormStatus } from "@/components/request-metro";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { METRO_BLOCK_LABEL } from "@/lib/metro-request";

export const metadata: Metadata = publicMetadata({
  title: "Request your metro",
  description:
    "Outside Indiana, Illinois, and Ohio? Request your metro. This does not create an account. A metro opens at 25 coach requests or 50 parent requests.",
  path: "/request-metro",
});

export default function RequestMetroPage({
  searchParams,
}: {
  searchParams: Promise<{ metro?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="wrap">
          <h1>{METRO_BLOCK_LABEL}</h1>
          <p>Loading the metro request form. This does not create an account.</p>
        </main>
      }
    >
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
      <h1 className="sr-only">{METRO_BLOCK_LABEL}</h1>
      <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-page-heading" />
    </main>
  );
}
