import type { MetadataRoute } from "next";

/** Installable app (PWA): "Install Connect" in Chrome/Edge opens it in its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JD Connect",
    short_name: "JD Connect",
    description: "Team chat, tasks and leads",
    start_url: "/chat",
    scope: "/",
    display: "standalone",
    background_color: "#F4F6FA",
    theme_color: "#5B4FE9",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Chat", url: "/chat" },
      { name: "Leads", url: "/leads" },
      { name: "Activity", url: "/activity" },
    ],
  };
}
