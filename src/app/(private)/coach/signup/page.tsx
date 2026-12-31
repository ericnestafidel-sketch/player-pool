import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { coachApplyHref } from "@/lib/coach-apply-path";

export const metadata = {
  title: "Coach application",
  robots: { index: false, follow: false },
};

type SignupSearch = Record<string, string | string[] | undefined>;

/** /coach/signup now opens the short application at /coach/apply. */
export default function CoachSignupRedirect({
  searchParams,
}: {
  searchParams: Promise<SignupSearch>;
}) {
  return (
    <Suspense fallback={null}>
      <Redirect searchParams={searchParams} />
    </Suspense>
  );
}

async function Redirect({ searchParams }: { searchParams: Promise<SignupSearch> }) {
  await connection();
  const query = await searchParams;
  redirect(coachApplyHref(query));
  return null;
}
