import { HEARD_ABOUT_OPTIONS } from "@/lib/signup-source";

/** Optional "How did you hear about us?" select. Works without JavaScript. */
export function HeardAboutSelect({ id = "heardAbout" }: { id?: string }) {
  return (
    <p className="heard-about">
      <label htmlFor={id}>How did you hear about us? (optional)</label>
      <select id={id} name="heardAbout" defaultValue="">
        <option value="">Choose one</option>
        {HEARD_ABOUT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </p>
  );
}
