import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, publicPageUrl, type PublicPath } from "@/lib/seo";

/** Date the static public pages last changed. The board is dated when the sitemap is built. */
const STATIC_LAST_MOD = "2026-12-14";

function lastModified(path: PublicPath): string {
  return path === "/board" ? new Date().toISOString() : STATIC_LAST_MOD;
}

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: publicPageUrl(path),
    lastModified: lastModified(path),
    changeFrequency: path === "/board" ? "daily" : path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : path === "/board" ? 0.9 : 0.6,
  }));
}
