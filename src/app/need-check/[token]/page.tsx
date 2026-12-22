import { connection } from "next/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { applyFillCheckAction, fillCheckConfirmLinks, loadFillCheckView } from "@/lib/need-fill-check";
import { verifyActionToken } from "@/lib/action-token";

export const metadata: Metadata = {
  title: "Need status",
  robots: { index: false, follow: false },
};

export default function NeedCheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  return (
    <Suspense fallback={<main className="form-wrap">Loading…</main>}>
      <NeedCheck params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function confirmAction(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const purpose = String(formData.get("purpose") ?? "");
  const result = await applyFillCheckAction(token, purpose);
  const { redirect } = await import("next/navigation");
  if (!result.ok) redirect(`/need-check/${encodeURIComponent(token)}?error=1`);
  redirect(`/need-check/${encodeURIComponent(token)}?done=${result.ok ? result.outcome : "error"}`);
}

async function NeedCheck({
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
  const view = await loadFillCheckView(token);
  const verified = verifyActionToken(token);
  const links =
    verified.ok
      ? fillCheckConfirmLinks({
          needId: verified.payload.subjectId,
          coachId: verified.payload.actorId,
          checkId: verified.payload.recordId,
        })
      : null;

  if (view.invalid) {
    return (
      <main className="form-wrap">
        <h1>That link is not valid</h1>
        <p>Ask for a new email from Player Pool, or sign in and update the Need from the board.</p>
      </main>
    );
  }
  if (view.expired) {
    return (
      <main className="form-wrap">
        <h1>That link has expired</h1>
        <p>Sign in and update the Need from the board if you still need to change it.</p>
      </main>
    );
  }

  const spot = `${view.ageGroup} spot in ${view.county} County`;

  if (query.done === "filled") {
    return (
      <main className="form-wrap">
        <h1>That spot is off the board</h1>
        <p>The {spot} is archived. Match emails for this Need stop.</p>
        {links?.undo ? (
          <p>
            <a className="btn navy" href={links.undo}>
              Undo / put it back
            </a>
          </p>
        ) : null}
      </main>
    );
  }
  if (query.done === "still_looking") {
    return (
      <main className="form-wrap">
        <h1>Still looking</h1>
        <p>The {spot} stays on the board. We will not ask again about this contact.</p>
      </main>
    );
  }
  if (query.done === "decremented") {
    return (
      <main className="form-wrap">
        <h1>One spot filled</h1>
        <p>The {spot} stays live with one fewer player needed.</p>
      </main>
    );
  }
  if (query.done === "reactivated") {
    return (
      <main className="form-wrap">
        <h1>The Need is live again</h1>
        <p>The {spot} is back on the board.</p>
      </main>
    );
  }
  if (query.done === "choose_spots" || (view.purpose === "need-filled" && view.playersNeeded > 1 && !query.done)) {
    const allToken = links?.allSpots?.split("/need-check/")[1] ?? "";
    const oneToken = links?.oneSpot?.split("/need-check/")[1] ?? "";
    return (
      <main className="form-wrap">
        <h1>All spots filled, or just one?</h1>
        <p>
          This {view.ageGroup} Need in {view.county} County still lists {view.playersNeeded} players. Confirm
          before anything changes.
        </p>
        {query.error ? <p className="field-error">Could not update that Need. Try again.</p> : null}
        <form action={confirmAction}>
          <input type="hidden" name="token" value={decodeURIComponent(allToken)} />
          <input type="hidden" name="purpose" value="need-all-spots" />
          <p>
            <button className="btn gold" type="submit">
              All spots filled
            </button>
          </p>
        </form>
        <form action={confirmAction}>
          <input type="hidden" name="token" value={decodeURIComponent(oneToken)} />
          <input type="hidden" name="purpose" value="need-one-spot" />
          <p>
            <button className="btn navy" type="submit">
              Just one
            </button>
          </p>
        </form>
      </main>
    );
  }

  const heading =
    view.purpose === "need-undo"
      ? "Put this Need back on the board?"
      : view.purpose === "need-open"
        ? "Keep this Need open?"
        : "Mark this Need filled?";
  const button =
    view.purpose === "need-undo" ? "Undo / reactivate" : view.purpose === "need-open" ? "No, still looking" : "Yes, filled";

  return (
    <main className="form-wrap">
      <h1>{heading}</h1>
      <p>
        {view.ageGroup} · {view.county} County, {view.state}. Opening this page does not change the Need.
        Press the button to confirm.
      </p>
      {query.error ? <p className="field-error">Could not update that Need. Try again.</p> : null}
      <form action={confirmAction}>
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="purpose" value={view.purpose} />
        <button className="btn gold" type="submit">
          {button}
        </button>
      </form>
    </main>
  );
}
