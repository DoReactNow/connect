/* Connect service worker: shows Web Push notifications on the desktop/phone and opens the app on click. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = { title: "JD Connect", body: event.data && event.data.text() }; }
  const title = p.title || "JD Connect";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      // Connect is open and in front: the page shows its own pop-up, so skip the system one (except lead alerts).
      const visible = wins.some((w) => w.visibilityState === "visible" && w.focused);
      if (visible && !String(p.kind || "").startsWith("lead.")) return;
      return self.registration.showNotification(title, {
      body: p.body || "",
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: p.id,
      data: { url: p.url || "/" },
      requireInteraction: p.priority === "high" && String(p.kind || "").startsWith("lead."),
      });
    }),
  );
});

// Network-first passthrough (needed by some browsers to offer "Install"); never caches private data.
self.addEventListener("fetch", () => {});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) if (w.url.startsWith(self.location.origin)) { w.navigate(url); return w.focus(); }
      return self.clients.openWindow(url);
    }),
  );
});
