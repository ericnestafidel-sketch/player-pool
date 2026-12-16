import { pathToFileURL } from "node:url";
import { parentNeedCatchupTargetsMatch, runParentNeedCatchup, type ParentNeedCatchupCount } from "@/lib/parent-need-alert";

const FLAG = "send-parent-need-catchup";
const SEND_CAP = 100;

function line(message: string): void {
  console.log(`[parent-need-catchup] ${message}`);
}

function describe(need: ParentNeedCatchupCount): string {
  return [
    `id=${need.id}`,
    `age=${need.ageGroup}`,
    `positions=${need.positions.join("|") || "-"}`,
    `area=${need.county}, ${need.state}`,
    `matched=${need.matched}`,
    `alreadySent=${need.alreadySent}`,
    `optedOut=${need.optedOut}`,
    `noEmail=${need.noEmail}`,
    `wouldSend=${need.wouldSend}`,
    `sent=${need.sent}`,
    `failed=${need.failed}`,
    need.error ? "error=1" : "error=0",
  ].join(" ");
}

/** Production only, and only while PARENT_NEED_CATCHUP is the arming flag. Counts only in the log. */
export async function runArmedParentNeedCatchup(): Promise<void> {
  if (process.env.VERCEL_ENV !== "production" || process.env.PARENT_NEED_CATCHUP !== FLAG) {
    return;
  }
  line("dry-run");
  const preview = await runParentNeedCatchup({ dryRun: true });
  if (!preview.ok) {
    line(`dry-run failed: ${preview.error}`);
    return;
  }
  for (const need of preview.needs) line(`dry-run ${describe(need)}`);
  if (preview.skipped.length > 0) line(`skipped=${preview.skipped.length}`);
  const wouldSend = preview.needs.reduce((sum, need) => sum + need.wouldSend, 0);
  if (!parentNeedCatchupTargetsMatch(preview.needs) || preview.needs.some((need) => need.error)) {
    line("not sending: open Needs are not the three expected");
    return;
  }
  if (wouldSend > SEND_CAP) {
    line(`not sending: ${wouldSend} emails is over the cap of ${SEND_CAP}`);
    return;
  }
  const ids = preview.needs.map((need) => need.id);
  line(`sending ids=${ids.length} wouldSend=${wouldSend}`);
  const sent = await runParentNeedCatchup({ dryRun: false, ids });
  if (!sent.ok) {
    line(`send failed: ${sent.error}`);
    return;
  }
  for (const need of sent.needs) line(`sent ${describe(need)}`);
  const failed = sent.needs.reduce((sum, need) => sum + need.failed, 0);
  const delivered = sent.needs.reduce((sum, need) => sum + need.sent, 0);
  line(`done sent=${delivered} failed=${failed}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runArmedParentNeedCatchup().catch((error: unknown) => {
    console.error("[parent-need-catchup] failed", error instanceof Error ? error.name : "");
    process.exitCode = 0;
  });
}
