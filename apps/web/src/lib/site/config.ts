/**
 * The public website's settings in one place.
 *
 * Apps: to switch a "coming soon" app to live, set `live: true` and its `href` (the store link). Amit tells us when
 * the App Store / Google Play / Microsoft Store / Mac builds are live — only this object needs to change.
 */
export const SITE_URL = "https://jdconnect.in";

/** Where the desktop update feed lives (apps/web/src/app/desktop/updates/[file]/route.ts serves it). */
export const DESKTOP_UPDATES_PATH = "/desktop/updates";

export type AppLink = { name: string; detail: string; live: boolean; href: string | null };

export const APPS = {
  windows: { name: "Windows", detail: "Windows 10 and 11, 64-bit", live: true, href: "/download" },
  microsoftStore: { name: "Microsoft Store", detail: "Windows 10 and 11", live: true, href: "https://apps.microsoft.com/detail/9P1LG3KTDL80" },
  web: { name: "Web", detail: "Chrome, Edge, Safari or Firefox", live: true, href: "/sign-in" },
  mac: { name: "Mac", detail: "macOS 13 or newer", live: true, href: "/download#mac" },
  iphone: { name: "iPhone", detail: "App Store", live: true, href: "https://apps.apple.com/app/id6844761589" },
  android: { name: "Android", detail: "Google Play", live: true, href: "https://play.google.com/store/apps/details?id=in.jdconnect.app" },
} satisfies Record<string, AppLink>;

/** Public pages on jdconnect.in: listed in app/sitemap.ts, allowed in public/robots.txt and served by lib/site/hosts.ts. */
export const PUBLIC_PAGES = ["/", "/download", "/security", "/contact", "/support", "/privacy", "/terms"] as const;

export const supportEmail = () => process.env.SUPPORT_EMAIL?.trim() || null;
