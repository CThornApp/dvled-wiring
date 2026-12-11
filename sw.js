/* Offline support: app shell cache-first; version.json and page navigations network-first (fall back to cache).
   The bundled data/catalog.json is part of the shell (cache-first) so the app can start instantly without the network.
   Cross-origin requests (the hosted catalog) are not intercepted, so the page can time them out itself. */
/* Bump VERSION on EVERY release (also js/config.js APP_VERSION and version.json) so installed home-screen PWAs swap caches cleanly. */
const VERSION = "connection-v1.4.2";
const SHELL = ["./", "index.html", "css/app.css", "js/config.js", "js/calc.js", "js/samsung.js", "js/engine.js", "js/app-samsung.js", "js/mixed-absen.js", "js/mixed-samsung.js", "js/mixed-layout.js", "js/mixed-ui.js", "js/render.js", "js/export.js", "js/overlay.js", "js/sytewise.js", "js/app.js",
  "vendor/jspdf.umd.min.js", "data/catalog.json", "manifest.webmanifest", "version.json", "assets/ion-logo-tm.png", "assets/ion-logo-tm-sm.png", "assets/connection-lockup.png", "assets/connection-lockup-sm.png", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const NAV_WAIT_MS = 3000; /* a page request that stalls this long on a bad connection is answered from the cache instead */
/* One cache entry per file: key = origin + path, never the query string (?t=… cache-busters would otherwise add an entry per request). */
const keyOf = (url) => url.origin + url.pathname;
const store = (url, res) => caches.open(VERSION).then((c) => c.put(keyOf(url), res)).catch(() => { });
const cached = (url, nav) => caches.match(keyOf(url)).then((r) => r || (nav ? caches.match("index.html") : undefined));
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => fetch(new Request(u, { cache: "reload" })).then((r) => { if (r.ok) return c.put(keyOf(new URL(u, self.registration.scope)), r); })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
async function networkFirst(req, url, waitMs) {
  const nav = req.mode === "navigate";
  const net = fetch(req).then((res) => { if (res.ok) store(url, res.clone()); return res; });
  net.catch(() => { });
  if (!waitMs) { try { return await net; } catch (err) { return (await cached(url, nav)) || Response.error(); } }
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(() => resolve(cached(url, nav)), waitMs); });
  try { return await Promise.race([net, slow.then((r) => r || net)]); }
  catch (err) { return (await cached(url, nav)) || Response.error(); }
  finally { clearTimeout(timer); }
}
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") { e.respondWith(networkFirst(req, url, NAV_WAIT_MS)); return; }
  if (url.pathname.endsWith("/version.json")) { e.respondWith(networkFirst(req, url, 0)); return; }
  e.respondWith(cached(url, false).then((r) => r || fetch(req).then((res) => { if (res.ok) store(url, res.clone()); return res; })));
});
