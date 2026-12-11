/* connectION — Sytewise launch-and-return.
 * Sytewise opens the planner with:
 *   ?lmid=<account>&fixid=<fixture>&new=0|1&returnUrl=<https url>[&config=<url-encoded JSON | base64url JSON>][&token=<opaque>]
 * When the launch passes the gate (https returnUrl on an allowed host, lmid > 0, fixid > 0, referrer origin
 * matching returnUrl when a referrer is present) the app skips the splash, scopes its state to the fixture
 * and shows "Save to Fixture". Save = multipart POST (payload JSON + PDF + DATA/POWER SVGs) to returnUrl, then
 * a top-level GET to returnUrl?pending=<id> so Sytewise can check its session lmid before committing.
 * DOM is touched only in renderPanel/refresh/save. */
(function () {
  "use strict";
  const CFG = window.IVS_CONFIG || {};
  const MAX_COLS = 64, MAX_ROWS = 40;
  const TAG = "[connectION→Sytewise]";
  let ctx = null;

  const posInt = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  const clamp = (v, a, b) => { v = Math.round(+v || a); return Math.max(a, Math.min(b, v)); };
  const bool = (v) => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v == null ? "" : v));

  /* Whitelist + coerce a config object (same rules as app.js readHash). Unknown keys are dropped. */
  function coerceConfig(c) {
    if (!c || typeof c !== "object" || Array.isArray(c)) return null;
    const o = {};
    if (typeof c.cabId === "string" && c.cabId) o.cabId = c.cabId;
    if (typeof c.ctrlId === "string" && c.ctrlId) o.ctrlId = c.ctrlId;
    if (c.cols != null) o.cols = clamp(c.cols, 1, MAX_COLS);
    if (c.rows != null) o.rows = clamp(c.rows, 1, MAX_ROWS);
    if (c.bitDepth != null) o.bitDepth = +c.bitDepth === 10 ? 10 : 8;
    if (c.fillMode != null) o.fillMode = c.fillMode === "serpentine" ? "serpentine" : "column";
    if (c.absenFactor != null) o.absenFactor = bool(c.absenFactor);
    if (c.circuitBasis != null) o.circuitBasis = c.circuitBasis === "max" ? "max" : "nec";
    if (c.volts != null) o.volts = +c.volts === 208 ? 208 : 120;
    if (c.breakerAmps != null && +c.breakerAmps > 0 && +c.breakerAmps <= 100) o.breakerAmps = +c.breakerAmps;
    ["proj", "cust", "by"].forEach((k) => { if (c[k] != null) o[k] = String(c[k]).slice(0, 200); });
    if (c.mode != null) o.mode = c.mode === "power" ? "power" : "data";
    // Mixed cabinet sizes (v1.4.0): { on, cols: { <1-based index>: <cabId> }, rows: { … } } — same shape as readHash mx/mc/mr.
    if (c.mix && typeof c.mix === "object") {
      const map = (m, max) => { const r = {}; if (m && typeof m === "object") Object.keys(m).forEach((k) => { const i = +k; if (Number.isInteger(i) && i >= 1 && i <= max && typeof m[k] === "string" && m[k]) r[i] = m[k]; }); return r; };
      o.mix = { on: bool(c.mix.on), cols: map(c.mix.cols, MAX_COLS), rows: map(c.mix.rows, MAX_ROWS) };
    }
    return o;
  }

  /* config may be URL-encoded JSON ("{...}") or base64url JSON. */
  function decodeConfig(raw) {
    if (!raw) return null;
    try {
      const t = raw.trim();
      if (t.startsWith("{")) return JSON.parse(t);
      const b64 = t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4);
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { console.warn(TAG, "config could not be decoded; starting from defaults.", e); return null; }
  }

  /* Read the launch query once. Returns ctx; ctx.active is false (and the app runs as today) unless the gate passes. */
  function parseLaunch() {
    if (ctx) return ctx;
    const q = new URLSearchParams(location.search);
    ctx = { active: false, lmid: posInt(q.get("lmid")), fixid: posInt(q.get("fixid")), isNew: bool(q.get("new")), returnUrl: null, origin: null, host: null, token: q.get("token") || "", config: null, reason: "" };
    const rawReturn = q.get("returnUrl");
    if (!rawReturn && !q.has("lmid") && !q.has("fixid")) { ctx.reason = "no launch params"; return ctx; }
    const fail = (why) => { ctx.reason = why; console.warn(TAG, "launch ignored:", why); return ctx; };
    let ru;
    try { ru = new URL(rawReturn); } catch (e) { return fail("returnUrl missing or invalid"); }
    if (ru.protocol !== "https:") return fail("returnUrl must be https (an http endpoint would be blocked as mixed content)");
    const allowed = ((CFG.SYTEWISE && CFG.SYTEWISE.ALLOWED_HOSTS) || []).map((h) => h.toLowerCase());
    if (!allowed.includes(ru.host.toLowerCase())) return fail(`returnUrl host ${ru.host} is not in IVS_CONFIG.SYTEWISE.ALLOWED_HOSTS`);
    if (!(ctx.lmid > 0)) return fail("lmid must be > 0");
    if (!(ctx.fixid > 0)) return fail("fixid must be > 0");
    if (document.referrer) {
      let refOrigin = null; try { refOrigin = new URL(document.referrer).origin; } catch (e) { }
      // A reload keeps the original referrer; same-origin referrers (our own page) are also fine.
      if (refOrigin && refOrigin !== ru.origin && refOrigin !== location.origin) return fail(`referrer ${refOrigin} does not match returnUrl origin ${ru.origin}`);
    }
    ctx.returnUrl = ru.href; ctx.origin = ru.origin; ctx.host = ru.host;
    if (!ctx.isNew) ctx.config = coerceConfig(decodeConfig(q.get("config")));
    ctx.active = true;
    console.info(TAG, "Sytewise session", { lmid: ctx.lmid, fixid: ctx.fixid, new: ctx.isNew, returnUrl: ctx.returnUrl, config: ctx.config });
    return ctx;
  }

  /* sessionStorage key so one fixture's edits never leak into another fixture or the global localStorage state. */
  const scopeKey = () => ctx && ctx.active ? `ivs.state.sw.${ctx.host}.${ctx.lmid}.${ctx.fixid}` : null;
  function loadScoped() { try { return coerceConfig(JSON.parse(sessionStorage.getItem(scopeKey()) || "null")); } catch (e) { return null; } }
  function saveScoped(stateWithMode) { try { sessionStorage.setItem(scopeKey(), JSON.stringify(stateWithMode)); } catch (e) { } }

  /* ---------- structured payload ---------- */
  function buildPayload(App) {
    const r = App.res, s = App.state, cat = App.cat;
    if (!r || !cat) return null;
    const cabinet = cat.cabinets.find((c) => c.id === s.cabId) || null;
    const controller = cat.controllers.find((c) => c.id === s.ctrlId) || null;
    const P = r.power || {}, D = r.data || {};
    let summary = null;
    try { summary = Object.fromEntries(window.IVSExport.summaryLines(App)); } catch (e) { }
    const len = (x) => Array.isArray(x) ? x.length : (x == null ? null : x);
    return {
      source: "connectION",
      appVersion: CFG.APP_VERSION,
      catalogVersion: cat.version,
      savedAt: new Date().toISOString(),
      lmid: ctx && ctx.lmid, fixid: ctx && ctx.fixid, origin: ctx && ctx.origin, token: (ctx && ctx.token) || "",
      brand: r.brand || (cabinet && cabinet.brand) || "absen",
      config: Object.assign({}, s, { mode: App.mode }),
      cabinet, controller,
      // Mixed cabinet sizes: full catalog entries for each substitute cabinet in use (empty when the switch is off).
      mixCabinets: (s.mix && s.mix.on) ? [...new Set([...Object.values(s.mix.cols || {}), ...Object.values(s.mix.rows || {})])].map((id) => cat.cabinets.find((c) => c.id === id)).filter(Boolean) : [],
      summary,
      totals: r.summary || null,
      power: { volts: P.volts, breakerA: P.breakerA, circuits: len(P.circuits), runs: len(P.runs), capCircuit: P.capCircuit, runCap: P.runCap, loadPer: P.loadPer, basisLabel: P.basisLabel },
      data: { controllers: len(D.controllers), chains: len(D.chains), portPx: D.portPx, perPort: D.perPort, igCount: D.ig ? D.ig.count : null, igSku: D.ig && D.ig.type ? D.ig.type.sku : null },
      bom: r.bom || null,
      warnings: r.warnings || []
    };
  }

  /* ---------- UI ---------- */
  const $ = (id) => document.getElementById(id);
  function renderPanel(App) {
    if (!ctx || !ctx.active || $("swPanel")) return;
    const note = $("basisNote"); if (!note) return;
    const box = document.createElement("div");
    box.id = "swPanel"; box.className = "swpanel";
    box.innerHTML = `<button id="btnSaveFixture" class="pill primary" type="button">Save to Fixture</button>
      <p class="tiny" id="swInfo"></p>
      <details class="swdebug"><summary class="tiny">Payload (debug)</summary><pre id="swPayload" style="max-height:40vh;overflow:auto;font-size:11px;white-space:pre-wrap;word-break:break-all"></pre></details>`;
    note.insertAdjacentElement("afterend", box);
    $("swInfo").textContent = `Fixture #${ctx.fixid} · account #${ctx.lmid} · returns to ${ctx.host}`;
    $("btnSaveFixture").onclick = () => save(App);
    refresh(App);
  }
  /* Debounced: one update() can persist state several times; log/render the payload once per tick. */
  let refreshT = 0;
  function refresh(App) {
    if (!ctx || !ctx.active) return;
    clearTimeout(refreshT);
    refreshT = setTimeout(() => {
      const p = buildPayload(App); if (!p) return;
      const pre = $("swPayload"); if (pre) pre.textContent = JSON.stringify(p, null, 2);
      console.log(TAG, "payload", p);
    }, 0);
  }

  /* ---------- save ---------- */
  let saving = false;
  async function save(App) {
    if (!ctx || !ctx.active || saving || !App.res) return;
    const btn = $("btnSaveFixture"), label = btn ? btn.textContent : "";
    const toast = (m, ms) => App.toast && App.toast(m, ms);
    saving = true; if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
    try {
      const payload = buildPayload(App);
      const pdfBlob = await window.IVSExport.pdf(App, { deliver: false });
      const svg = (mode) => new Blob([window.IVSRender.buildSvg(App.res, mode, { theme: "light" })], { type: "image/svg+xml" });
      const base = (window.IVSExport.fileBase ? window.IVSExport.fileBase(App) : "connectION").replace(/[^\w\-]+/g, "_");
      const fd = new FormData();
      fd.append("lmid", String(ctx.lmid)); fd.append("fixid", String(ctx.fixid));
      fd.append("token", ctx.token); fd.append("origin", ctx.origin);
      fd.append("payload", JSON.stringify(payload));
      fd.append("pdf", pdfBlob, `${base}_WIRING.pdf`);
      fd.append("svg_data", svg("data"), `${base}_DATA.svg`);
      fd.append("svg_power", svg("power"), `${base}_POWER.svg`);
      console.log(TAG, "POST", ctx.returnUrl, payload);
      const res = await fetch(ctx.returnUrl, { method: "POST", body: fd });
      let body = null; try { body = await res.json(); } catch (e) { }
      if (!res.ok || !body || !body.ok) throw new Error((body && body.error) || `Sytewise replied HTTP ${res.status}`);
      let next = null;
      if (body.next) { try { const u = new URL(body.next, ctx.returnUrl); if (u.origin === ctx.origin) next = u.href; } catch (e) { } }
      if (!next) {
        if (!body.pending) throw new Error("Sytewise reply had no pending id");
        const u = new URL(ctx.returnUrl); u.searchParams.set("pending", body.pending); next = u.href;
      }
      toast("Saved — returning to Sytewise…", 3000);
      location.href = next;
    } catch (e) {
      console.error(TAG, "save failed", e);
      toast("Save to Fixture failed: " + (e.message || e) + (e instanceof TypeError ? " (network/CORS/certificate — see console)" : ""), 7000);
      saving = false; if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  }

  window.IVSSytewise = { parseLaunch, coerceConfig, decodeConfig, scopeKey, loadScoped, saveScoped, buildPayload, renderPanel, refresh, save, get ctx() { return ctx; } };
})();
