import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ParentSignupVerify } from "@/components/parent-signup-verify";
import { clerkConfigured, getRequestViewer } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Verify email",
  robots: { index: false, follow: false },
};

export default function SignUpVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  return (
    <Suspense fallback={<main className="draft-preview">Finishing sign-up…</main>}>
      <Verify searchParams={searchParams} />
    </Suspense>
  );
}

async function Verify({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  await connection();
  const query = await searchParams;
  const token = query.draft ?? "";
  if (!clerkConfigured()) redirect("/sign-up");
  const viewer = await getRequestViewer();
  return <ParentSignupVerify token={token} signedIn={Boolean(viewer?.emailVerified)} />;
}
