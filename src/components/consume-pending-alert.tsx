"use client";

import { useEffect } from "react";
import { consumePendingSearchAlert } from "@/app/(private)/coach/search/actions";

export function ConsumePendingAlert({ pending }: { pending: boolean }) {
  useEffect(() => {
    if (pending) void consumePendingSearchAlert();
  }, [pending]);
  return null;
}
