"use client";

import { useState } from "react";
import { createGiftLinkAction } from "@/app/(private)/coach/invite/actions";

export function GiftLinkButton({ creditId }: { creditId: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        className="btn navy"
        type="button"
        onClick={() => {
          void createGiftLinkAction(creditId).then(async (result) => {
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setLink(result.path);
            setError(null);
            await navigator.clipboard?.writeText(result.path);
          });
        }}
      >
        Copy gift link
      </button>
      {link ? <p className="meta">{link}</p> : null}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}
