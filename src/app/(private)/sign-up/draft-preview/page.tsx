import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ParentDraftScreen1Form } from "@/components/parent-draft-screen1";
import { countOpenNeeds } from "@/lib/board";
import { attributionFromSearch } from "@/lib/parent-draft-screen1";

export const metadata: Metadata = {
  title: "List a player — Screen 1 preview",
  robots: { index: false, follow: false },
};

type PreviewSearch = Promise<Record<string, string | string[] | undefined>>;

export default function DraftPreviewPage({ searchParams }: { searchParams: PreviewSearch }) {
  return (
    <Suspense fallback={<main className="draft-preview">Loading…</main>}>
      <DraftPreview searchParams={searchParams} />
    </Suspense>
  );
}

async function DraftPreview({ searchParams }: { searchParams: PreviewSearch }) {
  await connection();
  const [openNeeds, query] = await Promise.all([countOpenNeeds(), searchParams]);
  return <ParentDraftScreen1Form openNeeds={openNeeds} initialAttribution={attributionFromSearch(query)} />;
}
