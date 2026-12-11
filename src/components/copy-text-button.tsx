"use client";

import { recordInviteCopyAction } from "@/app/(private)/coach/invite/actions";

export function CopyTextButton({
  label,
  text,
  kind,
}: {
  label: string;
  text: string;
  kind: "link" | "message";
}) {
  return (
    <button
      className="btn navy"
      type="button"
      onClick={() => {
        const write = navigator.clipboard?.writeText(text) ?? Promise.resolve();
        void write.then(() => recordInviteCopyAction(kind));
      }}
    >
      {label}
    </button>
  );
}
