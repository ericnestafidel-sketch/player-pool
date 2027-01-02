/** Fire-and-forget landing beacon. keepalive lets the write finish after a Link navigation. */
let beaconQueue: Promise<void> = Promise.resolve();
const sentBeacons = new Set<string>();

function beaconKey(audience: "parent" | "coach", event: string, step: string): string {
  return `${audience}:${event}:${step}`;
}

async function sendFunnelBeacon(audience: "parent" | "coach", event: string, step: string): Promise<boolean> {
  const body = JSON.stringify({ audience, event, step });
  try {
    const response = await fetch("/api/funnel", {
      method: "POST",
      body,
      keepalive: true,
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
    });
    return response.ok;
  } catch {
    // Landing counts stay best-effort. A blocked beacon must not break the page.
    return false;
  }
}

/**
 * Queue beacons so the first response can set pp_funnel before the next write.
 * Parallel start and draft_start posts used to mint two anonymous sessions.
 */
export function postFunnelBeacon(audience: "parent" | "coach", event: string, step = ""): void {
  const key = beaconKey(audience, event, step);
  if (sentBeacons.has(key)) return;
  sentBeacons.add(key);
  beaconQueue = beaconQueue
    .then(async () => {
      const ok = await sendFunnelBeacon(audience, event, step);
      if (!ok) sentBeacons.delete(key);
    })
    .catch(() => {
      sentBeacons.delete(key);
    });
}
