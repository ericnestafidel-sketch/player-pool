import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/launch";
import { PUBLIC_PATHS } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: [...PUBLIC_PATHS],
      // Disallow only noindex areas whose prefix does not also match an indexable page.
      // /board is indexable. /coach/ does not cover /coaches.
      disallow: [
        "/admin",
        "/parent",
        "/coach/",
        "/api",
        "/sign-in",
        "/sign-up",
        "/verify-email",
        "/players",
        "/continue",
        "/access-denied",
        "/resume",
      ],
    },
    sitemap: `${siteOrigin()}/sitemap.xml`,
    host: siteOrigin(),
  };
}
