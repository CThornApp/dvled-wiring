/* Offline support: app shell cache-first; catalog network-first (falls back to cache). */
/* Bump VERSION on EVERY release (also js/config.js APP_VERSION and version.json) so installed home-screen PWAs swap caches cleanly. */
const VERSION = "connection-v1.4.0";
const SHELL = ["./", "index.html", "css/app.css", "js/config.js", "js/calc.js", "js/samsung.js", "js/engine.js", "js/app-samsung.js", "js/mixed-absen.js", "js/mixed-samsung.js", "js/mixed-layout.js", "js/mixed-ui.js", "js/render.js", "js/export.js", "js/overlay.js", "js/app.js",
  "vendor/jspdf.umd.min.js", "data/catalog.json", "manifest.webmanifest", "version.json", "assets/ion-logo-tm.png", "assets/ion-logo-tm-sm.png", "assets/connection-lockup.png", "assets/connection-lockup-sm.png", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => fetch(new Request(u, { cache: "reload" })).then((r) => { if (r.ok) return c.put(u, r); })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  const isCatalog = url.pathname.endsWith("catalog.json") || url.pathname.endsWith("version.json");
  if (isCatalog || req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => { if (res.ok && url.origin === location.origin) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); } return res; })));
});
