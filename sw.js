/* Offline support: app shell cache-first; catalog network-first (falls back to cache). */
const VERSION = "ivs-wiring-v1.0.0";
const SHELL = ["./", "index.html", "css/app.css", "js/config.js", "js/calc.js", "js/render.js", "js/export.js", "js/overlay.js", "js/app.js",
  "vendor/jspdf.umd.min.js", "data/catalog.json", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  const isCatalog = url.pathname.endsWith("catalog.json");
  if (isCatalog || req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => { if (res.ok && url.origin === location.origin) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return res; })));
});
