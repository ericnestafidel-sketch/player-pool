import { connection } from "next/server";
import type { Metadata } from "next";
import { City12uPage } from "@/components/city-12u-page";
import { listPublicNeeds } from "@/lib/board";
import { CINCINNATI_12U, countCityNeeds, selectCityNeeds } from "@/lib/city-12u";
import { publicMetadata } from "@/lib/seo";
import { playerSignupStatus } from "@/lib/signup-access";

export const metadata: Metadata = publicMetadata({
  title: "Cincinnati 12U Baseball",
  absoluteTitle: CINCINNATI_12U.absoluteTitle,
  description: CINCINNATI_12U.description,
  path: "/cincinnati-12u",
});

/** Request-time render so the live Needs are not frozen during the build. */
export const instant = false;

export default async function Cincinnati12uPage() {
  await connection();
  const [open, signupStatus] = await Promise.all([listPublicNeeds(CINCINNATI_12U.state), playerSignupStatus()]);
  return (
    <City12uPage
      city={CINCINNATI_12U}
      needs={selectCityNeeds(CINCINNATI_12U, open)}
      openCount={countCityNeeds(CINCINNATI_12U, open)}
      signupStatus={signupStatus}
    />
  );
}
