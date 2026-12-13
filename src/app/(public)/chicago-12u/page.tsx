import { connection } from "next/server";
import type { Metadata } from "next";
import { City12uPage } from "@/components/city-12u-page";
import { listPublicNeeds } from "@/lib/board";
import { CHICAGO_12U, countCityNeeds, selectCityNeeds } from "@/lib/city-12u";
import { publicMetadata } from "@/lib/seo";
import { playerSignupStatus } from "@/lib/signup-access";

export const metadata: Metadata = publicMetadata({
  title: "Chicago 12U Baseball",
  absoluteTitle: CHICAGO_12U.absoluteTitle,
  description: CHICAGO_12U.description,
  path: "/chicago-12u",
});

/** Request-time render so the live Needs are not frozen during the build. */
export const instant = false;

export default async function Chicago12uPage() {
  await connection();
  const [open, signupStatus] = await Promise.all([listPublicNeeds(CHICAGO_12U.state), playerSignupStatus()]);
  return (
    <City12uPage
      city={CHICAGO_12U}
      needs={selectCityNeeds(CHICAGO_12U, open)}
      openCount={countCityNeeds(CHICAGO_12U, open)}
      signupStatus={signupStatus}
    />
  );
}
