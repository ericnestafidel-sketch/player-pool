/** Fire-and-forget landing beacon. keepalive lets the write finish after a Link navigation. */
export function postFunnelBeacon(audience: "parent" | "coach", event: string, step = ""): void {
  const body = JSON.stringify({ audience, event, step });
  try {
    void fetch("/api/funnel", {
      method: "POST",
      body,
      keepalive: true,
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
    });
  } catch {
    // Landing counts stay best-effort. A blocked beacon must not break the page.
  }
}
