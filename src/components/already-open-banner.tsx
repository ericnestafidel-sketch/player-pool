import Link from "next/link";
import { metroAlreadyOpenCopy, metroAlreadyOpenFromQuery } from "@/lib/metro-request";

export function AlreadyOpenBanner({
  open,
  role,
}: {
  open?: string | string[];
  role: "coach" | "parent";
}) {
  const state = metroAlreadyOpenFromQuery(open);
  if (!state) return null;
  return (
    <p className="status-badge badge-ok" role="status">
      {metroAlreadyOpenCopy(state, role)}{" "}
      {role === "parent" ? <Link href="/sign-up">List your player</Link> : <Link href="/coach/apply">Create free coach account</Link>}
    </p>
  );
}
