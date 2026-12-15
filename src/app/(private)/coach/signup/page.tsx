import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = {
  title: "Coach application",
  robots: { index: false, follow: false },
};

/** /coach/signup now opens the short application at /coach/apply. */
export default function CoachSignupRedirect({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Redirect searchParams={searchParams} />
    </Suspense>
  );
}

async function Redirect({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  await connection();
  const query = await searchParams;
  redirect(query.invite === "1" ? "/coach/apply?invite=1" : "/coach/apply");
  return null;
}
