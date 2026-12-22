// Back store alerts. Shows a notification when an order is paid. It never touches the shop's pages.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch (err) {}
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || "New order", { body: d.body || "Open your back store to see it.", icon: "assets/app-192.png", tag: d.tag, data: {} });
    for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage("sale");
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const page = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find(c => c.url.includes("/admin.html"));
    if (page) { page.postMessage("orders"); return page.focus(); }
    return self.clients.openWindow("admin.html#orders");
  })());
});
