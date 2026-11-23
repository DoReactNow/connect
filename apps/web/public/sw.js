/* Connect service worker: shows Web Push notifications on the desktop/phone and opens the app on click. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = { title: "Connect", body: event.data && event.data.text() }; }
  const title = p.title || "Connect";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: p.body || "",
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: p.id,
      data: { url: p.url || "/" },
      requireInteraction: p.priority === "high",
    }),
  );
});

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
