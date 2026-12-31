/** Canonical coach signup. Older /coach/sign-up and /coach/signup URLs redirect here. */
export const COACH_APPLY_PATH = "/coach/apply";

const PRESERVED_QUERY_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "ref",
  "pickup",
  "invite",
  "draft",
  "notice",
  "open",
] as const;

type SearchValue = string | string[] | undefined;

function firstValue(value: SearchValue): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? "";
  return value?.trim() ?? "";
}

/** Keep campaign, referral, pickup, and invite tags when an older coach URL redirects. */
export function preservedCoachApplyQuery(
  search: URLSearchParams | Record<string, SearchValue> | string | null | undefined,
): string {
  const incoming =
    typeof search === "string"
      ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
      : search instanceof URLSearchParams
        ? search
        : null;
  const params = new URLSearchParams();
  if (incoming) {
    for (const [key, value] of incoming.entries()) {
      if (!value) continue;
      params.append(key, value);
    }
  } else if (search && typeof search === "object") {
    for (const [key, raw] of Object.entries(search)) {
      const value = firstValue(raw);
      if (!value) continue;
      params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function coachApplyHref(
  search?: URLSearchParams | Record<string, SearchValue> | string | null,
  rest = "",
): string {
  const suffix = rest.replace(/^\/+/, "");
  const path = suffix ? `${COACH_APPLY_PATH}/${suffix}` : COACH_APPLY_PATH;
  return `${path}${preservedCoachApplyQuery(search)}`;
}

/** Google OAuth returns here so the coach stays on the apply flow. */
export function coachApplySsoCallbackHref(
  search?: URLSearchParams | Record<string, SearchValue> | string | null,
): string {
  return coachApplyHref(search, "sso-callback");
}

/** Clerk email-link leftovers such as verify-email-address continue on the code form. */
export function coachApplySubpathKeepsRoute(rest: string): boolean {
  return rest.replace(/^\/+|\/+$/g, "") === "sso-callback";
}

/** /coach/signup, /coach/sign-up, and Clerk subpaths continue on /coach/apply. */
export function legacyCoachSignupDestination(
  pathname: string,
  search?: URLSearchParams | Record<string, SearchValue> | string | null,
): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/coach/signup") return coachApplyHref(search);
  if (path === "/coach/sign-up") return coachApplyHref(search);
  if (path.startsWith("/coach/sign-up/")) {
    const rest = path.slice("/coach/sign-up/".length);
    return coachApplyHref(search, coachApplySubpathKeepsRoute(rest) ? rest : "");
  }
  return null;
}

export function alreadyOpenQuery(state: string): string {
  const code = state.trim().toUpperCase();
  return code ? `?open=${encodeURIComponent(code)}` : "";
}

export { PRESERVED_QUERY_KEYS };
