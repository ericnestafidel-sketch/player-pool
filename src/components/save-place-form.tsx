import { savePlace } from "@/app/(private)/sign-up/actions";

/** Optional email before the account exists, so a stall can resume the same sign-up. */
export function SavePlaceForm({ notice }: { notice: string | null }) {
  return (
    <form className="save-place" action={savePlace}>
      <p className="meta">
        Leave before creating an account? We can email you one private link back to this step. The
        email does not include a player&apos;s name or contact information.
      </p>
      {notice ? <p className="meta">{notice}</p> : null}
      <label htmlFor="save-place-email">Email for the resume link</label>
      <input id="save-place-email" name="email" type="email" autoComplete="email" required />
      <label className="check">
        <input name="rescueOptIn" type="checkbox" />
        <span>
          Also email me once if I still have not finished. That email&apos;s only purpose is to finish
          this sign-up. I can unsubscribe, and it is the only email like it.
        </span>
      </label>
      <button className="btn navy" type="submit">
        Email me a link to finish
      </button>
    </form>
  );
}
