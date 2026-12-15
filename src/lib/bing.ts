/**
 * Bing Webmaster site verification. The meta tag is rendered only when
 * BING_SITE_VERIFICATION is set to the value from Bing (the content of msvalidate.01).
 * The tag does not track visitors.
 */

export const BING_SITE_VERIFICATION_ENV = "BING_SITE_VERIFICATION";

export function bingSiteVerification(
  env: { BING_SITE_VERIFICATION?: string } = process.env as { BING_SITE_VERIFICATION?: string },
): string | null {
  const value = env.BING_SITE_VERIFICATION?.trim() ?? "";
  if (!value || value.length > 128 || /[^A-Za-z0-9]/.test(value)) return null;
  return value;
}

export function bingVerificationMetadata(
  env: { BING_SITE_VERIFICATION?: string } = process.env as { BING_SITE_VERIFICATION?: string },
): { other: { "msvalidate.01": string } } | undefined {
  const content = bingSiteVerification(env);
  if (!content) return undefined;
  return { other: { "msvalidate.01": content } };
}
