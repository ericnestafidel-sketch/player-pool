import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequestMetroSection, metroFormStatus } from "@/components/request-metro";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { COACH_APPLY_PATH } from "@/lib/coach-apply-path";

export const metadata: Metadata = publicMetadata({
  title: "Request your area outside Indiana, Illinois, and Ohio",
  description:
    "This page is only for metros outside Indiana, Illinois, and Ohio. It does not create an account. A metro opens at 25 coach requests or 50 parent requests.",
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
          <h1>Request your area outside Indiana, Illinois, and Ohio</h1>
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
      <h1>Request your area outside Indiana, Illinois, and Ohio</h1>
      <div className="box request-metro-in-state">
        <p>In Indiana, Illinois, or Ohio? You don&apos;t need this. Create your coach account</p>
        <p>
          <Link className="btn gold" href={COACH_APPLY_PATH}>
            Create your coach account
          </Link>
        </p>
        <p>
          Parents: <Link href="/sign-up">list your player</Link>
        </p>
      </div>
      <RequestMetroSection status={metroFormStatus(params.metro)} headingId="request-metro-page-heading" />
    </main>
  );
}
