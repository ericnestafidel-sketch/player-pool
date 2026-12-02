import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [
      {
        source: "/coaches.",
        destination: "/coaches",
        permanent: true,
      },
      {
        source: "/coach/signup.",
        destination: "/coach/signup",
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
