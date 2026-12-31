import { connection } from "next/server";
import { NeedsTickerBar } from "@/components/needs-ticker-bar";
import { countOpenNeeds, listOpenNeedHighlights } from "@/lib/board";
import { tickerCopy } from "@/lib/need-highlights";

/** Slim live ticker. Hidden when there are no open public Needs. */
export async function NeedsTicker() {
  await connection();
  const now = new Date();
  const [count, needs] = await Promise.all([countOpenNeeds(), listOpenNeedHighlights()]);
  if (count <= 0 || needs.length === 0) return null;
  return <NeedsTickerBar text={tickerCopy(count, needs, now)} />;
}
