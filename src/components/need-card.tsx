import Link from "next/link";
import { NeedSummary, needTitle, type NeedSummaryData } from "@/components/need-summary";

/**
 * One Need on the board list. Only the title is a link. A filled or closed Need is greyed out and has no
 * link (its page is not open to other viewers), except for the coach who posted it.
 */
export function NeedCard({
  id,
  need,
  mine,
}: {
  id: string;
  need: NeedSummaryData;
  mine: boolean;
}) {
  const inactive = need.needState !== "open";
  const linked = !inactive || mine;
  const title = needTitle(need);
  return (
    <article className={inactive ? "section-card need-card need-card-inactive" : "section-card need-card"}>
      <h2 className="need-title">{linked ? <Link href={"/board/" + id}>{title}</Link> : title}</h2>
      <NeedSummary need={need} />
      {mine ? <p className="meta">Your post</p> : null}
    </article>
  );
}
