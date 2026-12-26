"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MetroStatusMessages } from "@/components/metro-status";
import { metroFormStatus } from "@/lib/metro-request";

function MetroQueryStatusInner() {
  const params = useSearchParams();
  return <MetroStatusMessages status={metroFormStatus(params.get("metro"))} />;
}

/** Footer capture cannot read page searchParams, so it reads the waitlist status from the URL. */
export function MetroQueryStatus() {
  return (
    <Suspense fallback={null}>
      <MetroQueryStatusInner />
    </Suspense>
  );
}
