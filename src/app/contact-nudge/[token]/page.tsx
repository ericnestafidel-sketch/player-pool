import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { applyContactDecline, loadDeclineView } from "@/lib/contact-reply";

export const metadata: Metadata = {
  title: "Not a fit",
  robots: { index: false, follow: false },
};

export default function ContactNudgePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <Decline params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function confirmDecline(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const result = await applyContactDecline(token);
  const { redirect } = await import("next/navigation");
  if (!result.ok) redirect(`/contact-nudge/${encodeURIComponent(token)}?error=1`);
  redirect(`/contact-nudge/${encodeURIComponent(token)}?done=1`);
}

async function Decline({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  await connection();
  const { token: raw } = await params;
  const token = decodeURIComponent(raw);
  const query = await searchParams;
  const view = await loadDeclineView(token);
  if (view.invalid) {
    return (
      <main className="form-wrap">
        <h1>That link is not valid</h1>
        <p>Sign in and open your messages if you still want to reply or close the conversation.</p>
      </main>
    );
  }
  if (view.expired) {
    return (
      <main className="form-wrap">
        <h1>That link has expired</h1>
        <p>Sign in and open your messages to reply or close the conversation.</p>
      </main>
    );
  }
  if (query.done || view.done) {
    return (
      <main className="form-wrap">
        <h1>Marked not a fit</h1>
        <p>We told the other person so they are not waiting on a reply. No names or contact details were shared.</p>
      </main>
    );
  }
  return (
    <main className="form-wrap">
      <h1>Not a fit?</h1>
      <p>Opening this page does not close the conversation. Press the button to confirm.</p>
      {query.error ? <p className="field-error">Could not close that conversation. Try again.</p> : null}
      <form action={confirmDecline}>
        <input type="hidden" name="token" value={token} />
        <button className="btn navy" type="submit">
          Not a fit
        </button>
      </form>
    </main>
  );
}
