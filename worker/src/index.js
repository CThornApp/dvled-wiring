/* connectION wiring API — Cloudflare Worker.
 *   GET  /v1/models                → valid manufacturers / models / controllers (from the hosted catalog)
 *   POST /v1/wiring[?format=json]  → application/pdf (default) or the plan as JSON
 *   GET  /v1/health                → { ok, catalogVersion } (no key needed)
 * Auth: X-API-Key header must equal the API_KEY secret. CORS: ALLOWED_ORIGINS ("*" default). */
import { planWall, listModels, planPdf, PlanError, LIMITS } from "../../core/index.js";

const VERSION = "1.0.0";

/* ---------- catalog: module-level memo + Cache API, TTL from env ---------- */
let memo = null; // { cat, at, url }
export async function getCatalog(env, ctx, fetchImpl) {
  const url = env.CATALOG_URL || "https://chasthornhill.com/_connection/catalog.json";
  const ttl = (Number(env.CATALOG_TTL_SECONDS) || 600) * 1000, now = Date.now();
  if (memo && memo.url === url && now - memo.at < ttl) return memo.cat;
  const doFetch = fetchImpl || fetch;
  let cat = null;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(url, { method: "GET" });
  try {
    if (cache) { const hit = await cache.match(key); if (hit) { const c = await hit.json(); if (now - Number(hit.headers.get("x-fetched-at") || 0) < ttl) cat = c; } }
    if (!cat) {
      const r = await doFetch(url, { cf: { cacheTtl: Math.round(ttl / 1000) } });
      if (!r.ok) throw new Error("catalog HTTP " + r.status);
      cat = await r.json(); validateCatalog(cat);
      if (cache) { const body = JSON.stringify(cat); const put = cache.put(key, new Response(body, { headers: { "content-type": "application/json", "cache-control": `max-age=${Math.round(ttl / 1000)}`, "x-fetched-at": String(now) } })); if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put; }
    }
  } catch (e) {
    if (memo) return memo.cat; // serve stale on network failure
    throw e;
  }
  memo = { cat, at: now, url };
  return cat;
}
export function resetCatalogMemo() { memo = null; }
function validateCatalog(c) {
  if (!c || (c.schemaVersion !== 1 && c.schemaVersion !== 2) || !Array.isArray(c.cabinets) || !Array.isArray(c.controllers) || !c.electrical || !c.rules) throw new Error("Catalog schema mismatch");
}

/* ---------- CORS ---------- */
function corsHeaders(req, env) {
  const allow = String(env.ALLOWED_ORIGINS == null ? "*" : env.ALLOWED_ORIGINS).trim() || "*";
  const origin = req.headers.get("Origin");
  const h = { "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-API-Key", "Access-Control-Expose-Headers": "Content-Disposition, X-Catalog-Version, X-Render-Ms", "Access-Control-Max-Age": "86400" };
  if (allow === "*") h["Access-Control-Allow-Origin"] = "*";
  else if (origin && allow.split(",").map((s) => s.trim()).includes(origin)) { h["Access-Control-Allow-Origin"] = origin; h["Vary"] = "Origin"; }
  return h;
}
const json = (obj, status, extra) => new Response(JSON.stringify(obj, null, status >= 400 ? 2 : 0), { status: status || 200, headers: Object.assign({ "content-type": "application/json; charset=utf-8" }, extra || {}) });

/* Constant-time-ish string compare (avoids early exit on the first differing byte). */
function safeEqual(a, b) {
  a = String(a || ""); b = String(b || ""); let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
const fileName = (p) => [p.input.manufacturer, p.input.model, `${p.input.cols}x${p.input.rows}`, `${p.input.voltage}V`].join("_").replace(/[^\w.\-]+/g, "") + "_WIRING.pdf";

export async function handle(req, env, ctx, deps) {
  const url = new URL(req.url), cors = corsHeaders(req, env);
  const withCors = (r) => { for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; };
  if (req.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
  const path = url.pathname.replace(/\/+$/, "") || "/";
  try {
    if (path === "/v1/health" && req.method === "GET") { const cat = await getCatalog(env, ctx, deps && deps.fetch); return withCors(json({ ok: true, version: VERSION, catalogVersion: cat.version })); }
    if (path !== "/v1/models" && path !== "/v1/wiring") return withCors(json({ error: "Not found", endpoints: ["GET /v1/models", "POST /v1/wiring", "GET /v1/health"] }, 404));
    if (!env.API_KEY) return withCors(json({ error: "Server is missing the API_KEY secret" }, 500));
    if (!safeEqual(req.headers.get("X-API-Key"), env.API_KEY)) return withCors(json({ error: "Missing or invalid X-API-Key header" }, 401));
    if (path === "/v1/models") {
      if (req.method !== "GET") return withCors(json({ error: "Use GET /v1/models" }, 405, { Allow: "GET, OPTIONS" }));
      const cat = await getCatalog(env, ctx, deps && deps.fetch);
      return withCors(json({ catalogVersion: cat.version, voltages: LIMITS.voltages, breakerAmps: { default: LIMITS.defaultBreakerAmps, accepted: LIMITS.breakerAmps }, maxCols: LIMITS.maxCols, maxRows: LIMITS.maxRows, manufacturers: listModels(cat) }, 200, { "X-Catalog-Version": cat.version }));
    }
    // /v1/wiring
    if (req.method !== "POST") return withCors(json({ error: "Use POST /v1/wiring with a JSON body" }, 405, { Allow: "POST, OPTIONS" }));
    const format = (url.searchParams.get("format") || "pdf").toLowerCase();
    if (!["pdf", "json"].includes(format)) return withCors(json({ error: "format must be pdf or json", field: "format", valid: ["pdf", "json"] }, 400));
    const ct = req.headers.get("content-type") || "";
    if (!/application\/json/i.test(ct)) return withCors(json({ error: "Content-Type must be application/json", field: "Content-Type", valid: ["application/json"] }, 415));
    const text = await req.text();
    if (text.length > 16384) return withCors(json({ error: "Request body too large (16 KB max)" }, 413));
    let body; try { body = JSON.parse(text); } catch (e) { return withCors(json({ error: "Body is not valid JSON" }, 400)); }
    const cat = await getCatalog(env, ctx, deps && deps.fetch);
    const t0 = Date.now();
    const plan = planWall(body, cat);
    if (format === "json") return withCors(json(plan, 200, { "X-Catalog-Version": cat.version }));
    const bytes = await planPdf(plan, { compress: env.PDF_COMPRESS === "false" ? false : (env.PDF_COMPRESS || "native") });
    return withCors(new Response(bytes, { status: 200, headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${fileName(plan)}"`, "X-Catalog-Version": cat.version, "X-Render-Ms": String(Date.now() - t0), "cache-control": "no-store" } }));
  } catch (e) {
    if (e instanceof PlanError) return withCors(json(e.toJSON(), e.status || 400));
    return withCors(json({ error: "Internal error", detail: String(e && e.message || e) }, /catalog/i.test(String(e && e.message)) ? 502 : 500));
  }
}

export default { fetch: (req, env, ctx) => handle(req, env, ctx) };
