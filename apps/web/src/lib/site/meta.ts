import type { Metadata } from "next";
import { SITE_URL } from "./config";

/** Title, description, canonical URL and share tags for a public page. */
export function siteMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${SITE_URL}${path === "/" ? "" : path}`;
  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: { canonical: url || SITE_URL },
    openGraph: {
      type: "website",
      siteName: "JD Connect",
      locale: "en_IN",
      url: url || SITE_URL,
      title,
      description,
      images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630, alt: "JD Connect: team chat, tasks and website leads" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [`${SITE_URL}/opengraph-image`] },
    robots: { index: true, follow: true },
  };
}
