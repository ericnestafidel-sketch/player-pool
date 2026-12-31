import type { NextConfig } from "next";

/**
 * M1: browser security headers on every response.
 * The Content-Security-Policy is report-only for now (as the Dec 8 audit advises), so a
 * missing allowance shows up in the browser console instead of breaking Clerk sign-in.
 * Clerk runs on the custom domain clerk.player-pool.net and uses Cloudflare Turnstile for
 * bot protection. Vercel Web Analytics loads from /_vercel on this origin. Stripe.js is
 * allowed for when checkout opens. Highlight videos are plain links (YouTube or Hudl),
 * not embeds, so no video frame sources are needed.
 */
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://clerk.player-pool.net https://*.clerk.accounts.dev https://challenges.cloudflare.com https://js.stripe.com https://www.clarity.ms https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://img.clerk.com https://*.clarity.ms https://www.facebook.com",
  "font-src 'self' data:",
  "connect-src 'self' https://clerk.player-pool.net https://*.clerk.accounts.dev https://clerk-telemetry.com https://api.stripe.com https://vitals.vercel-insights.com https://*.clarity.ms https://c.bing.com https://www.facebook.com https://connect.facebook.net",
  "frame-src 'self' https://challenges.cloudflare.com https://clerk.player-pool.net https://*.clerk.accounts.dev https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicyReportOnly },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/coaches.",
        destination: "/coaches",
        permanent: true,
      },
      {
        source: "/coach/signup.",
        destination: "/coach/apply",
        permanent: true,
      },
      {
        source: "/coach/signup",
        destination: "/coach/apply",
        permanent: true,
      },
      {
        source: "/coach/sign-up",
        destination: "/coach/apply",
        permanent: true,
      },
      {
        source: "/coach/sign-up/:path*",
        destination: "/coach/apply/:path*",
        permanent: true,
      },
      {
        source: "/sign-up.",
        destination: "/sign-up",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
