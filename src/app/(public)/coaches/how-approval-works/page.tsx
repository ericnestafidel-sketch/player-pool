import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbJsonLd } from "@/components/site-jsonld";
import { publicMetadata } from "@/lib/seo";
import { COACH_APPROVAL_WORDING, COACH_PROOF_REQUIREMENT, FOUNDING_COACH_NOTE } from "@/lib/coach-approval-copy";

export const metadata: Metadata = publicMetadata({
  title: "How coach approval works",
  description:
    "What travel baseball coaches submit for Player Pool, how we hand-approve every coach, and how parents can block or report a coach. Contact details stay off the site.",
  path: "/coaches/how-approval-works",
});

export default function HowApprovalWorksPage() {
  return (
    <main className="wrap">
      <BreadcrumbJsonLd path="/coaches/how-approval-works" />
      <p className="meta">
        <Link href="/coaches">Coaches</Link>
      </p>
      <h1>How coach approval works</h1>
      <p className="lead">
        We hand-approve every coach before any player profile opens. {COACH_APPROVAL_WORDING}{" "}
        {FOUNDING_COACH_NOTE}
      </p>
      <h2>What you submit</h2>
      <ul>
        <li>{COACH_PROOF_REQUIREMENT}</li>
        <li>
          A reference is optional. If you add one, it is a league director or club admin. Reference
          contacts stay with admins.
        </li>
        <li>
          Agreement to the <Link href="/conduct">Coach Code of Conduct</Link>, the eligibility
          confirmation, and the <Link href="/terms">Terms of Use</Link>, including the safety rules
        </li>
      </ul>
      <h2>How review works</h2>
      <p>
        We review each application by hand, usually within 24–48 hours. You
        cannot see players while the request is pending. We can ask for more information, approve
        access, or decline it.
      </p>
      <h2>After approval</h2>
      <p>
        Parents can block or report a coach. A parent Report immediately suspends that coach while we review it. A listing report or an email report goes to staff review and does not automatically suspend a coach. A coach
        can block or report a parent thread. We can hide a profile or suspend the contact from the
        admin queue. A coach can also be removed or suspended for conduct problems. Coach contact
        information is never shown, and all messaging stays in the app. Only approved coaches can post
        to the needs board, and those posts can be reported too.
      </p>
      <p>
        <Link className="btn gold" href="/coach/sign-up">
          Create a coach account
        </Link>
      </p>
    </main>
  );
}
