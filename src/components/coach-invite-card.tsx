import { CopyTextButton } from "@/components/copy-text-button";
import { GiftLinkButton } from "@/components/gift-link-button";
import { assignCreditEmailAction } from "@/app/(private)/coach/invite/actions";
import type { InviteCardCredit } from "@/lib/referral";
import {
  CREDIT_EARNED_TEXT,
  GIVE_CREDIT_BODY,
  GIVE_CREDIT_NOTE,
  GIVE_CREDIT_TITLE,
  INVITE_CARD_BODY,
  INVITE_CARD_TERMS,
  INVITE_CARD_TITLE,
  SHARE_DISCLOSURE_NOTE,
  SUBSTITUTE_CREDIT_TEXT,
  foundingSpotsLine,
  invitedJoinedLine,
} from "@/lib/referral-rules";

export function CoachInviteCard({
  link,
  shareText,
  spotsRemaining,
  joinedCount,
  credits,
}: {
  link: string;
  shareText: string;
  spotsRemaining: number;
  joinedCount: number;
  credits: InviteCardCredit[];
}) {
  const spots = foundingSpotsLine(spotsRemaining);
  const joined = invitedJoinedLine(joinedCount);
  const banked = credits.filter((credit) => credit.status === "banked");
  const referrerBanked = banked.some((credit) => credit.kind === "referrer");
  const substituteBanked = banked.some((credit) => credit.kind === "referred");
  const given = credits.filter((credit) => credit.status === "assigned" || credit.status === "redeemed");
  const waiting = credits.some((credit) => credit.status === "pending_cap");
  return (
    <section className="section-card" id="invite-a-coach">
      <h2>{INVITE_CARD_TITLE}</h2>
      <p>{INVITE_CARD_BODY}</p>
      {spots ? <p>{spots}</p> : null}
      <p className="meta">{link}</p>
      <div className="roster-actions">
        <CopyTextButton label="Copy link" text={link} kind="link" />
        <CopyTextButton label="Copy message" text={shareText} kind="message" />
      </div>
      <p className="meta">{SHARE_DISCLOSURE_NOTE}</p>
      <p className="meta">{INVITE_CARD_TERMS}</p>
      {joined ? <p className="meta">{joined}</p> : null}
      {waiting ? (
        <p className="meta">You have the maximum of 10 banked credits. Another credit waits until you give one to a family.</p>
      ) : null}
      {referrerBanked ? <p>{CREDIT_EARNED_TEXT}</p> : null}
      {substituteBanked ? <p>{SUBSTITUTE_CREDIT_TEXT}</p> : null}
      {banked.map((credit) => (
        <div key={credit.id}>
          <h3>{GIVE_CREDIT_TITLE}</h3>
          <p>{GIVE_CREDIT_BODY}</p>
          <p className="meta">{GIVE_CREDIT_NOTE}</p>
          <form action={assignCreditEmailAction} className="form-actions">
            <input type="hidden" name="creditId" value={credit.id} />
            <label htmlFor={`parent-email-${credit.id}`}>Parent email</label>
            <input id={`parent-email-${credit.id}`} name="email" type="email" required autoComplete="off" />
            <button className="btn gold" type="submit">
              Send
            </button>
          </form>
          <GiftLinkButton creditId={credit.id} />
        </div>
      ))}
      {given.map((credit) => (
        <p className="meta" key={credit.id}>
          Given
          {credit.assignedEmail ? ` to ${credit.assignedEmail}` : ""}
          {credit.giftPath ? ` · ${credit.giftPath}` : ""}. Once given, it cannot be taken back. No cash value.
        </p>
      ))}
    </section>
  );
}
