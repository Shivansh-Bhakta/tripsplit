const shell = "tripsplit-offline-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(shell)
      .then((c) => c.addAll(["/offline.html", "/offline.js", "/icon-192.png"])),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  if (
    e.request.mode === "navigate" &&
    (u.pathname === "/" || u.pathname.startsWith("/trip/"))
  )
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (["/offline.js", "/icon-192.png"].includes(u.pathname))
    e.respondWith(caches.match(e.request).then((v) => v || fetch(e.request)));
});
