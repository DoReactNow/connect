import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE_URL } from "@/lib/site/config";

/** Public pages only (the app itself needs sign-in). Keep in step with public/robots.txt. */
export default function sitemap(): MetadataRoute.Sitemap {
  const weight: Record<string, number> = { "/": 1, "/download": 0.9, "/security": 0.7, "/contact": 0.6 };
  return PUBLIC_PAGES.map((p) => ({
    url: p === "/" ? SITE_URL : `${SITE_URL}${p}`,
    changeFrequency: p === "/" || p === "/download" ? "weekly" : "monthly",
    priority: weight[p] ?? 0.4,
  }));
}
