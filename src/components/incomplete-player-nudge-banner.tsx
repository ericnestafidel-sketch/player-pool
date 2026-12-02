"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADD_PLAYER_PATH } from "@/lib/parent-nudge";

export function IncompletePlayerNudgeBanner({
  spotsLeft,
  cap,
}: {
  spotsLeft: number;
  cap: number;
}) {
  const pathname = usePathname();
  if (pathname === ADD_PLAYER_PATH) return null;
  return (
    <div className="setup-banner">
      You&apos;re almost done — add your player to claim your free Spring 2027 spot ({spotsLeft} of{" "}
      {cap} left).{" "}
      <Link className="btn navy" href={ADD_PLAYER_PATH}>
        Add your player
      </Link>
    </div>
  );
}
