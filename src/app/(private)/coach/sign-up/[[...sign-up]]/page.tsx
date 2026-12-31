import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { coachApplyHref } from "@/lib/coach-apply-path";

export const metadata = {
  title: "Coach account",
  robots: { index: false, follow: false },
};

type SignUpParams = { "sign-up"?: string[] };
type SignUpSearch = Record<string, string | string[] | undefined>;

/** Older coach account URLs continue on /coach/apply, including Clerk's email-link steps. */
export default function CoachSignUpRedirect({
  params,
  searchParams,
}: {
  params: Promise<SignUpParams>;
  searchParams: Promise<SignUpSearch>;
}) {
  return (
    <Suspense fallback={null}>
      <Redirect params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Redirect({
  params,
  searchParams,
}: {
  params: Promise<SignUpParams>;
  searchParams: Promise<SignUpSearch>;
}) {
  await connection();
  const [route, query] = await Promise.all([params, searchParams]);
  const rest = (route["sign-up"] ?? []).filter(Boolean).join("/");
  redirect(coachApplyHref(query, rest));
  return null;
}
