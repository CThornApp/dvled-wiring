/* Cross-browser check (Chromium, Firefox, WebKit; desktop + phone emulation):
 *  1. load the app from a local static server, confirm it renders + computes a Samsung and an Absen wall with no console errors,
 *  2. import core/plan.js in the app page and confirm planWall() matches what the app computed (App.res),
 *  3. on a harness page that loads the same js/*.js + core/browser.js (+ pdf-lib via import map), build a PDF in-page.
 * Usage: node tools/browser-matrix.mjs [outDir]   (needs: npm i -D playwright && npx playwright install chromium firefox webkit) */
import { chromium, firefox, webkit, devices } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = process.argv[2] || "/workspace/connection-api-test/browsers";
fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const HARNESS = `<!doctype html><meta charset="utf-8"><title>core pdf harness</title>
<script type="importmap">{ "imports": { "pdf-lib": "/node_modules/pdf-lib/dist/pdf-lib.esm.min.js" } }</script>
<script src="/js/calc.js"></script><script src="/js/samsung.js"></script><script src="/js/engine.js"></script><script src="/js/render.js"></script>
<script type="module">
  window.runPdf = async (req) => {
    const core = await import("/core/browser.js");
    const cat = await (await fetch("/data/catalog.json")).json();
    const t0 = performance.now(); const plan = core.planWall(req, cat); const bytes = await core.planPdf(plan, { date: "2026-12-05" }); const ms = performance.now() - t0;
    const blob = new Blob([bytes], { type: "application/pdf" }); const url = URL.createObjectURL(blob); URL.revokeObjectURL(url); // the browser "Download PDF" path works
    return { ms, isU8: bytes instanceof Uint8Array, len: bytes.length, head: String.fromCharCode(...bytes.slice(0, 5)), b64: btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join("")), circuits: plan.summary.circuits, dataRuns: plan.summary.dataRuns, compressionStream: typeof CompressionStream !== "undefined" };
  };
  window.harnessReady = true;
</script>`;
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/__pdftest.html") { s.writeHead(200, { "content-type": "text/html" }); return s.end(HARNESS); }
  if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); }
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); s.end(b); });
}).listen(46800);
const BASE = "http://127.0.0.1:46800";
const WALLS = [
  { name: "Samsung IE015R 12x8 208V", hash: "cab=IE015R&ctrl=SBB-SNOWJMU&c=12&r=8&m=data&v=208", req: { manufacturer: "Samsung", model: "IE015R", cols: 12, rows: 8, voltage: 208, controller: "SBB-SNOWJMU" } },
  { name: "Absen KLCOB1.2V2 8x6 120V", hash: "cab=KLCOB1.2V2&ctrl=VX2000PRO&c=8&r=6&m=power&v=120", req: { manufacturer: "Absen", model: "KLCOB1.2V2", cols: 8, rows: 6, voltage: 120, controller: "VX2000PRO" } }
];
const ENGINES = [["chromium", chromium, null], ["firefox", firefox, null], ["webkit", webkit, null], ["chromium (Pixel 7)", chromium, "Pixel 7"], ["webkit (iPhone 14)", webkit, "iPhone 14"]];
const results = [];
for (const [label, type, dev] of ENGINES) {
  const browser = await type.launch(); const version = browser.version();
  const ctx = await browser.newContext(dev ? devices[dev] : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  for (const w of WALLS) {
    const row = { browser: label, version, wall: w.name }; errs.length = 0;
    try {
      await page.goto("about:blank"); await page.goto(`${BASE}/index.html?catalog=data/catalog.json&nosplash#${w.hash}`);
      await page.waitForSelector("#svgHost svg", { timeout: 20000 }); await page.waitForTimeout(400);
      const app = await page.evaluate(() => { const r = window.IVSApp.res; return { cab: r.cab.id, ctrl: r.ctrl.id, volts: r.power.volts, circuits: r.summary.circuits, dataRuns: r.summary.dataRuns, cabinets: r.summary.cabinets, cells: document.querySelectorAll("#svgHost svg .cab").length, topSum: document.getElementById("topSum").textContent }; });
      const core = await page.evaluate(async (req) => { // ES-module import of the shared planner, wired to the app's own engine globals
        const { createPlanner } = await import("/core/plan.js"); const P = createPlanner({ Engine: window.IVSEngine, Render: window.IVSRender });
        const plan = P.planWall(req, window.IVSApp.cat); const r = window.IVSApp.res;
        const same = JSON.stringify([plan.data, plan.power, plan.summary]) === JSON.stringify([r.data, r.power, r.summary]);
        return { same, svgSame: window.IVSRender.buildSvg(plan.res, "data", { theme: "light" }) === window.IVSRender.buildSvg(r, "data", { theme: "light" }) };
      }, w.req);
      row.render = app.cells === app.cabinets && app.cabinets === w.req.cols * w.req.rows ? "OK" : `cells ${app.cells}/${app.cabinets}`;
      row.compute = app.volts === w.req.voltage && app.ctrl === w.req.controller ? `OK (${app.circuits} ckts, ${app.dataRuns} data runs)` : JSON.stringify(app);
      row.coreParity = core.same && core.svgSame ? "OK" : JSON.stringify(core);
      row.appConsoleErrors = errs.length; row.appErrorText = errs.slice(0, 3).join(" | ");
      errs.length = 0;
      await page.goto(`${BASE}/__pdftest.html`); await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 15000 });
      const pdf = await page.evaluate((req) => window.runPdf(req), w.req);
      const file = path.join(OUT, `${label.replace(/[^\w]+/g, "_")}_${w.name.replace(/[^\w.]+/g, "_")}.pdf`); fs.writeFileSync(file, Buffer.from(pdf.b64, "base64"));
      row.pdf = pdf.isU8 && pdf.head === "%PDF-" && pdf.len > 5000 && pdf.circuits === app.circuits ? `OK ${Math.round(pdf.len / 1024)} KB in ${pdf.ms.toFixed(0)} ms${pdf.compressionStream ? "" : " (no CompressionStream: uncompressed)"}` : JSON.stringify({ ...pdf, b64: undefined });
      row.pdfFile = file; row.pdfConsoleErrors = errs.length; row.pdfErrorText = errs.slice(0, 3).join(" | ");
    } catch (e) { row.error = String(e.message || e).split("\n")[0]; }
    results.push(row); console.log(JSON.stringify(row));
  }
  await browser.close();
}
srv.close();
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.error || r.render !== "OK" || !String(r.compute).startsWith("OK") || r.coreParity !== "OK" || !String(r.pdf).startsWith("OK") || r.appConsoleErrors || r.pdfConsoleErrors);
console.log(bad.length ? `FAIL: ${bad.length} of ${results.length}` : `PASS: all ${results.length} browser/wall checks`);
process.exit(bad.length ? 1 : 0);
