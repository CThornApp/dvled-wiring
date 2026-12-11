/* IVS dvLED Wiring Planner — UI controller */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const fmt = (n, d = 0) => (n == null || !isFinite(n)) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const PRESETS = [[4, 4], [6, 6], [8, 8], [12, 6], [24, 4], [15, 15]];

  const App = window.IVSApp = {
    cat: null, catMeta: null, res: null, mode: "data", selected: null,
    state: { cabId: "NX2.5", ctrlId: "VX400PRO", cols: 8, rows: 8, bitDepth: 8, fillMode: "column", absenFactor: true, circuitBasis: "nec", volts: (window.IVS_CONFIG && IVS_CONFIG.POWER.DEFAULT_VOLTS) || 120, breakerAmps: (window.IVS_CONFIG && IVS_CONFIG.POWER.DEFAULT_BREAKER_A) || 20, proj: "", cust: "", by: "", mix: { on: false, cols: {}, rows: {} } },
    vb: null, contentKey: ""
  };

  function toast(msg, ms) { const t = $("toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("hidden"), ms || 3000); }
  App.toast = toast;

  /* ---------- catalog loading ----------
   * Start instantly from the best LOCAL copy (saved hosted copy in localStorage, else the bundled data/catalog.json that the
   * service worker precaches), then check the hosted catalog in the background (4 s cutoff) and swap it in only if its version differs. */
  const CATALOG_FETCH_MS = 4000;
  const BUNDLED_URL = "data/catalog.json";
  const catKey = () => (window.IVS_CONFIG && IVS_CONFIG.CACHE_KEY) || "ivs.catalog.v1";
  let bundledP = null;
  function loadBundled() { // default cache mode: the service worker answers from its precache, no network round trip
    if (!bundledP) {
      bundledP = fetch(BUNDLED_URL).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then((c) => { validateCatalog(c); return c; });
      bundledP.catch(() => { bundledP = null; });
    }
    return bundledP;
  }
  /* Exactly one catalog key is ever kept (CACHE_KEY). Older builds never used another name, but sweep any stray ivs.catalog* keys anyway. */
  function sweepStorage() {
    try {
      const key = catKey(), stray = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && /^ivs\.catalog/.test(k) && k !== key) stray.push(k); }
      stray.forEach((k) => localStorage.removeItem(k));
    } catch (e) { }
  }
  function readSaved(url) {
    const key = catKey();
    try {
      const o = JSON.parse(localStorage.getItem(key) || "null");
      if (o && o.cat && o.url === url) { validateCatalog(o.cat); return o; }
    } catch (e) { }
    try { if (localStorage.getItem(key) != null) localStorage.removeItem(key); } catch (e) { } // unreadable / for another source: drop it
    return null;
  }
  async function fetchHosted(url) { // network fetch with a hard cutoff (abort + race, so a stalled host can never hold the app)
    const ac = new AbortController(); let timer;
    const limit = new Promise((_, rej) => { timer = setTimeout(() => { try { ac.abort(); } catch (e) { } rej(new Error("timed out after " + (CATALOG_FETCH_MS / 1000) + " s")); }, CATALOG_FETCH_MS); });
    try {
      return await Promise.race([(async () => {
        const r = await fetch(url, { cache: "no-store", signal: ac.signal });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const text = await r.text(); const cat = JSON.parse(text);
        validateCatalog(cat);
        return cat;
      })(), limit]);
    } finally { clearTimeout(timer); }
  }
  /* First paint copy: saved hosted copy if valid, else bundled. Never touches the hosted server. */
  async function loadLocal(url) {
    const saved = readSaved(url);
    if (saved) return { cat: saved.cat, url, from: "saved", savedAt: saved.savedAt };
    try { return { cat: await loadBundled(), url: BUNDLED_URL, from: "bundled" }; }
    catch (err) { throw new Error("Could not load the bundled product catalog (" + (err.message || err) + ") and no saved copy exists yet. Connect to the internet and reload once."); }
  }
  /* ?catalog=<url> (testing override): fetch that one directly, never read or write the saved copy. */
  async function loadOverride(url) {
    try { return { cat: await fetchHosted(url), url, from: "network" }; }
    catch (err) {
      try { return { cat: await loadBundled(), url: BUNDLED_URL, from: "bundled", err: String(err) }; }
      catch (e2) { throw new Error("Could not load product catalog from " + url + " (" + (err.message || err) + ") and the bundled copy is unavailable."); }
    }
  }
  /* Background refresh. Never throws. Result: {ok, changed, prevVersion} or {ok:false}. */
  async function refreshCatalog(loaded, url) {
    try {
      const cat = await fetchHosted(url);
      const meta = App.catMeta;
      if (cat.version === App.cat.version) { meta.from = "network"; meta.url = url; renderCatalogStatus(); return { ok: true, changed: false }; }
      const prevVersion = loaded.from === "saved" ? App.cat.version : null;
      try { localStorage.setItem(catKey(), JSON.stringify({ url, savedAt: new Date().toISOString(), cat })); } catch (e) { /* quota: keep the old single copy */ } // raw hosted copy, before any supplement
      const sup = await supplementMixData(cat, "network");
      App.cat = cat; App.catMeta = { cat, url, from: "network", mixSupplement: sup };
      renderCatalogStatus();
      const s = App.state, before = s.cabId;
      buildControls(); update(s.cabId !== before); // same state, new catalog; view/zoom kept unless the product vanished
      return { ok: true, changed: true, prevVersion };
    } catch (err) {
      if (loaded.from === "saved") { $("banner").textContent = "Offline: using saved catalog v" + loaded.cat.version + " (saved " + new Date(loaded.savedAt).toLocaleString() + ")."; $("banner").classList.remove("hidden"); }
      return { ok: false, err: String(err) };
    }
  }
  function renderCatalogStatus() {
    const m = App.catMeta; if (!m || !m.cat) return;
    $("spCat").textContent = "Catalog v" + m.cat.version + (m.from === "saved" ? " (saved copy)" : "");
    $("foot").innerHTML = "Catalog v" + esc(m.cat.version) + " · updated " + esc(m.cat.updatedAt.slice(0, 10)) + " · source " + esc(m.url) + " (" + m.from + ")" + (m.mixSupplement ? " · mixed-size cabinets from bundled v" + esc(m.mixSupplement.version) : "") + " · Planning aid — verify against current manufacturer documents and local electrical code.";
  }
  /* Mixed cabinet sizes need the mixGroup tags and the mix-only substitute cabinets (catalog 2026.12.09-1+).
   * If the loaded catalog (hosted, saved or ?catalog=) predates them, borrow ONLY those from the bundled data/catalog.json.
   * Existing entries are never replaced; with the mixed switch off nothing here changes any result. */
  async function supplementMixData(cat, from) {
    try {
      if (from === "bundled" || cat.cabinets.some((c) => c.mixOnly)) return null;
      const b = await loadBundled();
      const have = new Map(cat.cabinets.map((c) => [c.id, c])); let tagged = 0, added = 0;
      b.cabinets.forEach((bc) => {
        const c = have.get(bc.id);
        if (c) { if (bc.mixGroup && !c.mixGroup) { c.mixGroup = bc.mixGroup; tagged++; } return; }
        if (!bc.mixOnly || !bc.mixGroup) return;
        if (!cat.cabinets.some((x) => !x.mixOnly && x.mixGroup === bc.mixGroup)) return; // base product not in the loaded catalog
        cat.cabinets.push(bc); added++;
      });
      return (tagged || added) ? { version: b.version, tagged, added } : null;
    } catch (e) { return null; }
  }
  function validateCatalog(c) {
    if (!c || (c.schemaVersion !== 1 && c.schemaVersion !== 2) || !Array.isArray(c.cabinets) || !Array.isArray(c.controllers) || !c.electrical || !c.rules) throw new Error("Catalog schema mismatch");
  }

  /* ---------- state ---------- */
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    const s = App.state;
    if (h.get("cab")) s.cabId = h.get("cab");
    if (h.get("ctrl")) s.ctrlId = h.get("ctrl");
    if (h.get("c")) s.cols = clamp(+h.get("c"), 1, MAX_COLS);
    if (h.get("r")) s.rows = clamp(+h.get("r"), 1, MAX_ROWS);
    if (h.get("bits")) s.bitDepth = +h.get("bits") === 10 ? 10 : 8;
    if (h.get("fill")) s.fillMode = h.get("fill") === "serpentine" ? "serpentine" : "column";
    if (h.get("m")) App.mode = h.get("m") === "power" ? "power" : "data";
    if (h.get("v")) s.volts = +h.get("v") === 208 ? 208 : 120;
    else if (h.get("vb")) s.volts = h.get("vb") === "cfg208" ? 208 : 120; // legacy Samsung links
    if (h.get("mx") != null) { // mixed cabinet sizes: mx=1&mc=9~NX1.5-240x540,10~…&mr=…
      const parse = (v) => { const o = {}; (v || "").split(",").filter(Boolean).forEach((p) => { const i = p.indexOf("~"); if (i > 0) o[+p.slice(0, i)] = p.slice(i + 1); }); return o; };
      s.mix = { on: h.get("mx") === "1", cols: parse(h.get("mc")), rows: parse(h.get("mr")) };
    }
    if (h.get("a") && +h.get("a") > 0 && +h.get("a") <= 100) s.breakerAmps = +h.get("a"); // 30 A-ready: not exposed in the UI yet
  }
  function writeHash() {
    const s = App.state;
    const h = `cab=${encodeURIComponent(s.cabId)}&ctrl=${encodeURIComponent(s.ctrlId)}&c=${s.cols}&r=${s.rows}&bits=${s.bitDepth}&fill=${s.fillMode}&m=${App.mode}&v=${s.volts}${s.breakerAmps !== 20 ? "&a=" + s.breakerAmps : ""}${mixHash(s)}`;
    history.replaceState(null, "", location.pathname + location.search + "#" + h);
    persistState();
  }
  /* Sytewise sessions keep state per fixture in sessionStorage and never touch the global localStorage state. */
  const SW = () => window.IVSSytewise && IVSSytewise.ctx && IVSSytewise.ctx.active ? IVSSytewise : null;
  function persistState() {
    const snap = Object.assign({}, App.state, { mode: App.mode });
    if (SW()) { SW().saveScoped(snap); if (App.res) SW().refresh(App); return; }
    try { localStorage.setItem("ivs.state", JSON.stringify(snap)); } catch (e) { }
  }
  function applyState(o) {
    if (!o) return;
    const m = o.mode; o = Object.assign({}, o); delete o.mode;
    Object.assign(App.state, o); if (m) App.mode = m;
  }
  function mixHash(s) { // empty when the switch is off → hash identical to the stock app
    if (!s.mix || !s.mix.on) return "";
    const enc = (o) => Object.keys(o || {}).sort((a, b) => a - b).map((k) => k + "~" + encodeURIComponent(o[k])).join(",");
    return `&mx=1${enc(s.mix.cols) ? "&mc=" + enc(s.mix.cols) : ""}${enc(s.mix.rows) ? "&mr=" + enc(s.mix.rows) : ""}`;
  }
  const MAX_COLS = 64, MAX_ROWS = 40;
  const brandOf = (x) => (x && x.brand) || "absen";
  const curBrand = () => brandOf(App.cat && App.cat.cabinets.find((c) => c.id === App.state.cabId));
  const isSam = () => curBrand() === "samsung";
  App.isSam = isSam;
  function clamp(v, a, b) { v = Math.round(+v || a); return Math.max(a, Math.min(b, v)); }

  /* ---------- controls ---------- */
  function buildControls() {
    const cat = App.cat;
    const s = App.state;
    if (!cat.cabinets.some((c) => c.id === s.cabId)) s.cabId = cat.cabinets[0].id;
    const brands = []; cat.cabinets.forEach((c) => { const b = brandOf(c); if (!brands.includes(b)) brands.push(b); });
    const bName = (b) => (cat.manufacturers && cat.manufacturers[b] && cat.manufacturers[b].name) || (b === "absen" ? "Absen" : b);
    $("selBrand").innerHTML = brands.map((b) => `<option value="${esc(b)}">${esc(bName(b))}</option>`).join("");
    $("brandRow").classList.toggle("hidden", brands.length < 2);
    $("presets").innerHTML = PRESETS.map(([c, r]) => `<button data-c="${c}" data-r="${r}">${c}×${r}</button>`).join("");
    fillCabs(); fillCtrls();
    $("inCols").value = s.cols; $("inRows").value = s.rows; $("selBits").value = s.bitDepth; $("selFill").value = s.fillMode;
    $("chkAbsen").checked = s.absenFactor; $("chkMaxBreaker").checked = s.circuitBasis === "max";
    $("inProj").value = s.proj; $("inCust").value = s.cust; $("inBy").value = s.by;

    $("selBrand").onchange = (e) => { const first = App.cat.cabinets.find((c) => brandOf(c) === e.target.value && !c.mixOnly); if (!first) return; s.cabId = first.id; resetMixForProduct(); fillCabs(); fillCtrls(); update(true); };
    $("selCab").onchange = (e) => { s.cabId = e.target.value; resetMixForProduct(); fillCtrls(); update(true); };
    /* mixed cabinet sizes switch (off by default) */
    if (!s.mix) s.mix = { on: false, cols: {}, rows: {} };
    $("chkMixed").checked = !!s.mix.on; $("mixedHint").classList.toggle("hidden", !s.mix.on);
    if (s.mix.on && !Object.keys(s.mix.cols || {}).length && !Object.keys(s.mix.rows || {}).length) App.mixEdit = true;
    $("chkMixed").onchange = (e) => { s.mix.on = e.target.checked; $("mixedHint").classList.toggle("hidden", !s.mix.on); App.mixEdit = s.mix.on; window.IVSMixedUI.sel.clear(); if (s.mix.on) toggleDrawer(false); update(true); };
    $("btnEditCabs").onclick = () => window.IVSMixedUI.edit(App);
    $("segVolts").onclick = (e) => { const b = e.target.closest("button[data-v]"); if (!b) return; s.volts = +b.dataset.v === 208 ? 208 : 120; syncPower(); update(false); };
    $("selCtrl").onchange = (e) => { s.ctrlId = e.target.value; update(false); };
    const dim = () => { s.cols = clamp($("inCols").value, 1, MAX_COLS); s.rows = clamp($("inRows").value, 1, MAX_ROWS); $("inCols").value = s.cols; $("inRows").value = s.rows; update(true); };
    $("inCols").onchange = dim; $("inRows").onchange = dim;
    $("presets").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; s.cols = +b.dataset.c; s.rows = +b.dataset.r; $("inCols").value = s.cols; $("inRows").value = s.rows; update(true); };
    $("selBits").onchange = (e) => { s.bitDepth = +e.target.value; update(false); };
    $("selFill").onchange = (e) => { s.fillMode = e.target.value; update(false); };
    $("chkAbsen").onchange = (e) => { s.absenFactor = e.target.checked; update(false); };
    $("chkMaxBreaker").onchange = (e) => { s.circuitBasis = e.target.checked ? "max" : "nec"; update(false); };
    ["inProj", "inCust", "inBy"].forEach((id) => $(id).oninput = (e) => { s[{ inProj: "proj", inCust: "cust", inBy: "by" }[id]] = e.target.value; persistState(); });

    $("modeData").onclick = () => setMode("data");
    $("modePower").onclick = () => setMode("power");
    document.querySelectorAll(".tab").forEach((t) => t.onclick = () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
      ["summary", "legend", "manuals"].forEach((p) => $("panel-" + p).classList.toggle("hidden", p !== t.dataset.tab));
    });
    $("drawerBtn").onclick = () => toggleDrawer(true);
    $("cfgChip").onclick = () => toggleDrawer(true);
    $("drawerClose").onclick = () => toggleDrawer(false);
    $("scrim").onclick = () => toggleDrawer(false);
    $("btnPng").onclick = () => window.IVSExport.png(App).catch((e) => toast("PNG export failed: " + e.message, 5000));
    $("btnPdf").onclick = () => window.IVSExport.pdf(App).catch((e) => toast("PDF export failed: " + e.message, 5000));
    $("btnOverlay").onclick = () => window.IVSOverlay.open(App);
  }
  /* Brand-filtered selectors: Absen shows only Absen cabinets + NovaStar; Samsung only Samsung cabinets + compatible S-Boxes. */
  function fillCabs() {
    const cat = App.cat, s = App.state, brand = curBrand();
    const groups = {};
    cat.cabinets.filter((c) => brandOf(c) === brand && !c.mixOnly).forEach((c) => (groups[c.series] = groups[c.series] || []).push(c));
    $("selCab").innerHTML = Object.keys(groups).map((g) => `<optgroup label="${esc(g)}">${groups[g].map((c) => `<option value="${esc(c.id)}">${esc(c.name)} — ${c.pitch} mm · ${c.wMm}×${c.hMm} mm</option>`).join("")}</optgroup>`).join("");
    $("selBrand").value = brand; $("selCab").value = s.cabId;
  }
  function fillCtrls() {
    const cat = App.cat, s = App.state, brand = curBrand(); const cab = cat.cabinets.find((c) => c.id === s.cabId);
    let list = cat.controllers.filter((c) => brandOf(c) === brand);
    /* Strict S-Box compatibility: a Samsung cabinet only ever offers the S-Boxes in cab.sboxes (Samsung Display Configurator) unless cab.sboxStrict === false. */
    if (brand === "samsung" && cab.sboxes && cab.sboxStrict !== false) { const strict = cab.sboxes.map((id) => list.find((c) => c.id === id)).filter(Boolean); if (strict.length) list = strict; }
    const cg = {};
    list.forEach((c) => (cg[c.family] = cg[c.family] || []).push(c));
    const cOpt = (c) => brand === "samsung"
      ? (c.noIG
        ? `<option value="${esc(c.id)}">Samsung ${esc(c.name)} — ${c.ports}× Ethernet (≤${fmt(c.portMaxPx / 1e3, 0)}k px/port) → cabinets · ${c.maxW}×${c.maxH}</option>`
        : `<option value="${esc(c.id)}">Samsung ${esc(c.name)} — ${c.ports}× ${c.trunk === "fiber" ? "fiber ONE CONNECT" : "copper HDBT"} → I/G · ${c.maxW}×${c.maxH}</option>`)
      : c.modular
      ? `<option value="${esc(c.id)}">NovaStar ${esc(c.name)} — ${c.ports} ports · ${fmt(c.maxPx / 1e6, 1)}M px per card (≤${c.cardsPerUnit} cards)</option>`
      : `<option value="${esc(c.id)}">NovaStar ${esc(c.name)} — ${c.ports} ports · ${fmt(c.maxPx / 1e6, 1)}M px</option>`;
    $("selCtrl").innerHTML = Object.keys(cg).map((g) => `<optgroup label="${esc(g)}">${cg[g].map(cOpt).join("")}</optgroup>`).join("");
    if (!list.some((c) => c.id === s.ctrlId)) s.ctrlId = (brand === "samsung" && cab.defaultSbox && list.some((c) => c.id === cab.defaultSbox)) ? cab.defaultSbox : list[0].id;
    $("selCtrl").value = s.ctrlId;
    const sam = brand === "samsung";
    $("ctrlLabel").textContent = sam ? "S-Box (Samsung)" : "Controller";
    ["rowAbsen", "rowBits"].forEach((id) => $(id).classList.toggle("hidden", sam));
    syncPower();
  }
  /* Power toggle + 100% label follow state.{volts,breakerAmps}: NEC 80% = round(V×A×0.8), 100% = V×A. */
  function syncPower() {
    const s = App.state, v = s.volts === 208 ? 208 : 120, a = s.breakerAmps || 20;
    s.volts = v;
    [["btnV120", 120], ["btnV208", 208]].forEach(([id, x]) => { const b = $(id); b.classList.toggle("on", v === x); b.setAttribute("aria-pressed", v === x); });
    const w = (x) => Math.round(x).toLocaleString("en-US");
    $("lblMaxBreaker").textContent = `Load to 100% of ${a} A (${w(v * a)} W) instead of NEC 80% (${w(v * a * 0.8)} W)`;
    $("basisNote").textContent = `${v} V · ${a} A branch circuits · Front view.`;
  }
  function resetMixForProduct() { // a different product: old substitutions no longer apply; reopen the editor if the switch is on
    const s = App.state; if (!s.mix) return; const had = Object.keys(s.mix.cols || {}).length + Object.keys(s.mix.rows || {}).length;
    s.mix.cols = {}; s.mix.rows = {}; if (s.mix.on) { App.mixEdit = true; window.IVSMixedUI.sel.clear(); if (had) toast("New product: cabinet substitutions were reset to full size.", 3500); }
  }
  function toggleDrawer(on) { document.body.classList.toggle("drawer-open", on); $("scrim").classList.toggle("hidden", !on); }

  function setMode(m) {
    App.mode = m;
    $("modeData").classList.toggle("active", m === "data"); $("modePower").classList.toggle("active", m === "power");
    $("modeData").setAttribute("aria-selected", m === "data"); $("modePower").setAttribute("aria-selected", m === "power");
    $("modeLabel").textContent = m === "data" ? (isSam() ? "DATA WIRING · S-BOX → I/G → OCM" : "DATA WIRING") : `POWER WIRING (${App.res && App.res.power.volts ? App.res.power.volts : 120} VAC ${App.res && App.res.power.breakerA ? App.res.power.breakerA : 20} A)`;
    $("modeLabel").classList.toggle("pow", m === "power");
    if (!App.res) return;
    renderSvg(); renderLegend(); writeHash();
  }

  /* ---------- compute + render ---------- */
  function update(refit) {
    const s = App.state;
    const ctrl = App.cat.controllers.find((c) => c.id === s.ctrlId);
    const sam = isSam();
    if (!sam && s.bitDepth === 10 && ctrl.port10 == null) { s.bitDepth = 8; $("selBits").value = 8; toast(`${ctrl.name}: 10-bit per-port load not published by NovaStar — using 8-bit.`, 4500); }
    /* with the mixed switch off (or on with no substitutions) this is the stock engine call, unchanged. */
    const baseCab = App.cat.cabinets.find((c) => c.id === s.cabId);
    if (s.mix && s.mix.on) s.mix = window.IVSMixed.sanitize(App.cat, baseCab, s.cols, s.rows, s.mix);
    let useMix = !!(s.mix && s.mix.on && !App.mixEdit);
    if (useMix) { try { App.res = window.IVSMixed.compute(App.cat, s, s.mix); } catch (e) { toast(e.message, 6000); App.mixEdit = true; useMix = false; } }
    if (!useMix) App.res = window.IVSEngine.computeWall(App.cat, s);
    const rec = useMix ? window.IVSMixed.recommend(App.cat, s, s.mix) : window.IVSEngine.recommendController(App.cat, s);
    const best = rec[0]; const mine = rec.find((x) => x.ctrl.id === s.ctrlId);
    const hint = $("recHint");
    if (best && sam) {
      const need = mine ? mine.count : null;
      if (need > 1) { hint.className = "hint warn"; hint.textContent = `needs ${need}× S-Box · ${App.res.data.ig.count} I/G`; }
      else { hint.className = "hint"; hint.textContent = `✓ 1 S-Box · ${App.res.data.ig.count} I/G card${App.res.data.ig.count > 1 ? "s" : ""}`; }
    } else if (best) {
      const need = mine ? mine.count : null;
      const bestTxt = window.IVSCalc.qtyLabel(best.ctrl, best.cards).replace("NovaStar ", "");
      if (need > 1) { hint.className = "hint warn"; hint.textContent = `needs ${need}× · Auto-rec: ${bestTxt}`; }
      else if (best.ctrl.id !== s.ctrlId && ((best.ctrl.tier || 1) < (ctrl.tier || 1) || window.IVSCalc.unitPorts(best.ctrl) < window.IVSCalc.unitPorts(ctrl))) { hint.className = "hint"; hint.textContent = `Auto-rec: ${bestTxt}`; }
      else { hint.className = "hint"; hint.textContent = "✓ 1 unit fits"; }
    }
    App.recommend = rec;
    if (refit) App.vb = null;
    App.selected = null; $("inspector").classList.add("hidden");
    document.querySelectorAll("#presets button").forEach((b) => b.classList.toggle("on", +b.dataset.c === s.cols && +b.dataset.r === s.rows));
    renderSvg(); renderSummary(); renderLegend(); renderManuals(); writeHash(); setMode(App.mode);
    const S = App.res.summary;
    const vTxt = `${App.res.power.volts} V${App.res.power.breakerA !== 20 ? " / " + App.res.power.breakerA + " A" : ""}`;
    $("cfgChipTxt").textContent = `${App.res.cab.name} · ${App.res.ctrl.modular ? App.res.ctrl.unitName : App.res.ctrl.name}${S.units > 1 ? " ×" + S.units : ""} · ${S.cols}×${S.rows} · ${vTxt}`;
    window.IVSMixedUI.renderBar(App);
    if (App.mixEdit) { $("topSum").textContent = `Editing cabinets · ${App.res.cab.name} ${S.cols}×${S.rows} · press DONE to generate wiring`; return; }
    if (App.res.mixed) { $("topSum").textContent = `${App.res.cab.name} MIXED ${S.cols}×${S.rows} → ${App.res.mixed.sizeUnits} · ${S.resW}×${S.resH} · ${S.ctrlLabel.replace("NovaStar ", "").replace("Samsung ", "")}${sam ? ` · ${S.igs} I/G` : ""} · ${S.circuits} ckts @ ${vTxt}`; $("cfgChipTxt").textContent += " · mixed"; return; }
    $("topSum").textContent = `${App.res.cab.name} ${S.cols}×${S.rows} · ${S.resW}×${S.resH} · ${S.ctrlLabel.replace("NovaStar ", "").replace("Samsung ", "")}${sam ? ` · ${S.igs} I/G` : ""} · ${S.circuits} ckts @ ${vTxt}`;
  }

  function renderSvg() {
    const host = $("svgHost");
    host.innerHTML = App.mixEdit ? window.IVSMixedUI.editorSvg(App) : window.IVSRender.buildSvg(App.res, App.mode, { theme: "dark", selected: App.selected });
    const svg = host.querySelector("svg");
    svg.removeAttribute("width"); svg.removeAttribute("height");
    App.content = { w: +svg.dataset.w, h: +svg.dataset.h };
    if (!App.vb) fit(); else applyVb();
  }
  function hostSize() { const r = $("canvasWrap").getBoundingClientRect(); return { w: Math.max(1, r.width), h: Math.max(1, r.height) }; }
  function fit() {
    const { w, h } = hostSize(); const C = App.content; const pad = 1.04;
    const s = Math.max(C.w * pad / w, C.h * pad / h);
    App.vb = { w: w * s, h: h * s, x: C.w / 2 - (w * s) / 2, y: C.h / 2 - (h * s) / 2 };
    applyVb();
  }
  function currentScale() {
    if (!App.vb || !App.content) return 1;
    const { w, h } = hostSize(); const C = App.content;
    const fitW = w * Math.max((C.w * 1.04) / w, (C.h * 1.04) / h);
    return fitW / App.vb.w;
  }
  function syncTouchAction() {
    const wrap = $("canvasWrap"); if (!wrap) return;
    wrap.classList.toggle("is-zoomed", currentScale() > 1.02);
  }
  function applyVb() {
    const svg = $("svgHost").querySelector("svg"); if (!svg) return;
    const { w, h } = hostSize(); // keep viewBox aspect == host aspect
    const v = App.vb; const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    const s = Math.max(v.w / w, v.h / h); v.w = w * s; v.h = h * s; v.x = cx - v.w / 2; v.y = cy - v.h / 2;
    svg.setAttribute("viewBox", `${v.x} ${v.y} ${v.w} ${v.h}`);
    syncTouchAction();
  }
  function zoomAt(f, px, py) { // f>1 zoom in; px,py host pixel coords
    const { w, h } = hostSize(); const v = App.vb;
    const minW = App.res.cab.wMm * 0.8, maxW = Math.max(App.content.w, App.content.h * w / h) * 4;
    let nw = Math.max(minW, Math.min(maxW, v.w / f)); const k = nw / v.w;
    const sx = v.x + (px / w) * v.w, sy = v.y + (py / h) * v.h;
    v.x = sx - (sx - v.x) * k; v.y = sy - (sy - v.y) * k; v.w *= k; v.h *= k; applyVb();
  }
  App.fit = fit;

  function bindPanZoom() {
    const wrap = $("canvasWrap");
    const pts = new Map(); let last = null, moved = 0, downT = 0;
    const local = (e) => { const r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const pageScrollableTouch = (e) => e.pointerType === "touch" && pts.size < 2 && currentScale() <= 1.02;
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button,.inspector")) return;
      pts.set(e.pointerId, local(e)); moved = 0; downT = Date.now(); last = snapshot();
      if (pts.size >= 2) wrap.classList.add("is-zoomed");
      // At 1×, do not capture a single finger — iOS needs that to scroll the page (tabs live below the diagram).
      if (!pageScrollableTouch(e)) {
        try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
    });
    function snapshot() { const a = [...pts.values()]; if (a.length >= 2) return { mid: { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; if (a.length === 1) return { mid: a[0], d: 0 }; return null; }
    wrap.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, local(e)); const now = snapshot(); if (!now || !last) { last = now; return; }
      const dx = now.mid.x - last.mid.x, dy = now.mid.y - last.mid.y; moved += Math.abs(dx) + Math.abs(dy);
      if (pageScrollableTouch(e)) { last = now; return; }
      const { w, h } = hostSize(); const v = App.vb;
      v.x -= dx * v.w / w; v.y -= dy * v.h / h;
      if (now.d && last.d) zoomAt(now.d / last.d, now.mid.x, now.mid.y); else applyVb();
      last = now;
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const single = pts.size === 1; pts.delete(e.pointerId); last = snapshot();
      if (single && moved < 10 && Date.now() - downT < 600) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (App.mixEdit) { const m = el && el.closest && el.closest("[data-mix],[data-mixcol],[data-mixrow]"); if (m) window.IVSMixedUI.tap(App, m); return; }
        const igEl = el && el.closest && el.closest(".igbadge");
        if (igEl && isSam()) { window.IVSSamUI.openIg(App, +igEl.dataset.ig); return; }
        const g = el && el.closest && el.closest(".cab");
        if (g) inspect(g.dataset.cab);
      }
    };
    wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
    wrap.addEventListener("wheel", (e) => { e.preventDefault(); const p = local(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
    $("zIn").onclick = () => { const { w, h } = hostSize(); zoomAt(1.4, w / 2, h / 2); };
    $("zOut").onclick = () => { const { w, h } = hostSize(); zoomAt(1 / 1.4, w / 2, h / 2); };
    $("zFit").onclick = fit;
    $("z100").onclick = () => { // cabinet-level: ~3 cabinets across, centred on selection or bottom-left
      const cab = App.res.cab; const [c, r] = (App.selected || "1,1").split(",").map(Number);
      const C = App.content; const rows = App.res.cfg.rows; const base = Math.min(cab.wMm, cab.hMm);
      const mL = base * 0.55, mT = base * 0.25;
      const cx = mL + (c - 0.5) * cab.wMm, cy = mT + (rows - r + 0.5) * cab.hMm;
      const { w, h } = hostSize(); const vw = cab.wMm * 3.2; const vh = vw * h / w;
      App.vb = { x: Math.max(-vw * 0.1, Math.min(C.w - vw * 0.9, cx - vw / 2)), y: cy - vh / 2, w: vw, h: vh }; applyVb();
    };
    $("zReset").onclick = () => { App.selected = null; $("inspector").classList.add("hidden"); renderSvg(); fit(); };
    let rt; const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { if (App.res) fit(); }, 120); };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", () => setTimeout(() => { if (App.res) fit(); }, 300));
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(wrap);
  }

  function inspect(key) {
    if (isSam()) { App.selected = key; $("inspector").innerHTML = window.IVSSamUI.inspector(App, key); $("inspector").classList.remove("hidden");
      $("inspector").querySelector(".x").onclick = () => { App.selected = null; $("inspector").classList.add("hidden"); renderSvg(); };
      const igb = $("inspector").querySelector("[data-ig]"); if (igb) igb.onclick = () => window.IVSSamUI.openIg(App, +igb.dataset.ig);
      renderSvg(); return; }
    App.selected = key; const res = App.res; const cell = res.cells[key]; const d = (res.mixed && cell.d) || res.derived; const cCab = (res.mixed && cell.cab) || res.cab;
    const dch = res.data.chains ? res.data.chains[cell.dChain] : null; const pr = res.power.runs[cell.pRun];
    $("inspector").innerHTML = `<div><b>C${cell.c}-R${cell.r}</b> · ${esc(cCab.name)} · ${cCab.wMm}×${cCab.hMm} mm · ${cCab.pxW}×${cCab.pxH} px · ${fmt(d.maxW)} W max / ${fmt(d.avgW)} W typ</div>
      <button class="iconbtn x" aria-label="Close">✕</button>
      <div>DATA: ${dch ? `Ctrl <b>${dch.ctrl}</b> / Port <b>${dch.port}</b> / Step <b>${cell.dStep}</b> of ${dch.cells.length} (${dch.label})` : "—"}</div>
      <div>POWER: Circuit <b>${pr.circuit}</b> / Run <b>${pr.letter}</b> / Step <b>${cell.pStep}</b> of ${pr.cells.length} (${pr.label})${pr.unverified ? " · <b class=\"warn\">power chain limit UNAVAILABLE (needs Absen)</b>" : ""}</div>`;
    $("inspector").classList.remove("hidden");
    $("inspector").querySelector(".x").onclick = () => { App.selected = null; $("inspector").classList.add("hidden"); renderSvg(); };
    renderSvg();
  }

  function renderSummary() {
    if (App.mixEdit) { $("panel-summary").innerHTML = window.IVSMixedUI.editorSummary(App); return; }
    renderSummaryStock();
    if (App.res.mixed) $("panel-summary").insertAdjacentHTML("afterbegin", window.IVSMixedUI.mixedSummary(App));
  }
  function renderSummaryStock() {
    if (isSam()) { $("panel-summary").innerHTML = window.IVSSamUI.summary(App); return; }
    const r = App.res, S = r.summary, E = App.cat.electrical;
    const items = [
      ["Cabinets", `${S.cabinets} (${S.cols}×${S.rows})`], ["Wall size", `${fmt(S.wFt, 2)} × ${fmt(S.hFt, 2)} ft`], ["Wall size (mm)", `${fmt(S.wMm, 1)} × ${fmt(S.hMm, 1)}`],
      ["Diagonal", `${fmt(S.diagIn, 1)} in`], ["Resolution", `${S.resW} × ${S.resH}`], ["Total pixels", fmt(S.px)],
      ["Weight (cabinets)", `${fmt(S.lbs, 0)} lb / ${fmt(S.kg, 1)} kg`], ["Max power", `${fmt(S.maxW)} W`], ["Typical power", `${fmt(S.avgW)} W`],
      [`Max amps @${r.power.volts}V`, `${fmt(S.maxA, 1)} A`], [`Typical amps @${r.power.volts}V`, `${fmt(S.avgA, 1)} A`], ["Design load (circuits)", `${fmt(S.designVA)} ${r.cfg.absenFactor ? "VA" : "W"} · ${fmt(S.designA, 1)} A`],
      ["Heat max / typ", `${fmt(S.btuMax)} / ${fmt(S.btuAvg)} BTU/h`], ["Controllers", S.ctrlLabel],
      ["Data home runs", fmt(S.dataRuns)], [`${r.power.breakerA} A circuits @${r.power.volts}V`, fmt(S.circuits)], ["Power home runs", fmt(S.powerRuns)],
      ["Cabinets / data port", `${r.data.perPort || "—"} (${fmt(r.data.portPx)} px cap)`],
      ["Cabinets / power run", `${r.power.runCap} — ${r.power.limitedBy}`], ["Circuit limit", `${fmt(r.power.circuitLimit)} W (${r.cfg.circuitBasis === "max" ? "100%" : "NEC 80%"} of ${r.power.volts} V × ${r.power.breakerA} A)`]
    ];
    $("panel-summary").innerHTML = `<div class="kv">${items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
      ${r.warnings.length ? `<h3>Notes &amp; warnings</h3><ul>${r.warnings.map((w) => `<li class="warn">${esc(w)}</li>`).join("")}</ul>` : ""}
      <h3>Controller options for this wall</h3><table><tr><th>Controller</th><th>Qty</th><th>Ports used</th></tr>${App.recommend.map((x, i) => `<tr><td>${i === 0 ? "★ " : ""}NovaStar ${esc(x.ctrl.modular ? x.ctrl.unitName : x.ctrl.name)}${x.ctrl.modular ? `<br><small>${x.cards}× ${esc(x.ctrl.cardName)}</small>` : ""}</td><td>${x.count}</td><td>${x.ports} of ${x.cards * x.ctrl.ports}</td></tr>`).join("")}</table>`;
  }

  function lineLegendHtml(res, mode, full) {
    const LL = window.IVSRender.lineLegend(res, mode); const sw = window.IVSRender.legendSwatchSvg;
    const col = full ? "#222" : "#e8edf2";
    if (full) return `<div class="ll-tab"><h3>Line style legend — solid vs. dashed</h3>${LL.items.map((it) => `<div class="ll-item" style="color:#e8edf2">${sw(it.dash, "#e8edf2", 64, 10, it.zag)}<span><b>${it.name}</b> — ${esc(it.desc)}</span></div>`).join("")}${LL.notes.map((n) => `<p class="tiny">${esc(n)}</p>`).join("")}<p class="tiny">START ▶ marks the outlet / port the cable comes from; ■ END is the last cabinet in the chain; arrows show cable direction.</p></div>`;
    return `<div class="ll-row"><b>${mode === "data" ? "DATA" : "POWER"} LINES</b>${LL.items.map((it) => `<span class="ll-item">${sw(it.dash, col, 38, 8, it.zag)}<span>${esc(it.short)}</span></span>`).join("")}</div><div class="ll-note">${esc(LL.notes[0])}${LL.items.length > 1 ? " Dashed ≠ different cable." : ""}</div>`;
  }
  function renderLineLegend() {
    const el = $("lineLegend"); el.innerHTML = lineLegendHtml(App.res, App.mode, false);
  }

  function renderLegend() {
    if (App.mixEdit) { renderLineLegend(); $("lineLegend").innerHTML = `<div class="ll-row"><b>CABINET EDITOR</b><span>Colour = cabinet size · yellow = selected · press DONE to generate wiring</span></div>`; $("panel-legend").innerHTML = `<p class="tiny">The wiring legend appears after DONE.</p>`; return; }
    renderLegendStock();
    if (App.res.mixed) $("panel-legend").insertAdjacentHTML("afterbegin", window.IVSMixedUI.legendExtra(App));
  }
  function renderLegendStock() {
    const r = App.res, P = window.IVSRender.PALETTE;
    renderLineLegend();
    if (isSam()) { $("panel-legend").innerHTML = lineLegendHtml(r, App.mode, true) + window.IVSSamUI.legend(App); window.IVSSamUI.bindLegend(App); return; }
    if (App.mode === "data") {
      if (r.data.error) { $("panel-legend").innerHTML = `<p class="warn">${esc(r.data.error)}</p>`; return; }
      const LLH = lineLegendHtml(r, "data", true);
      const rows = r.data.chains.map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
        return `<tr><td><span class="sw" style="background:${P[ch.id % P.length]}"></span><b>${ch.label}</b></td><td>CTRL ${ch.ctrl}</td><td>P${ch.port}</td><td>${ch.cells.length}</td><td>C${s[0]}-R${s[1]} → C${e[0]}-R${e[1]}</td><td>${fmt(ch.px)}</td><td>${fmt(ch.pct * 100, 1)}%</td></tr>`; }).join("");
      const ctl = r.data.controllers.map((k) => `<tr><td>${r.ctrl.modular ? "CARD" : "CTRL"} ${k.index}</td><td>${esc(r.ctrl.modular ? `${r.ctrl.unitName} ${Math.ceil(k.index / r.ctrl.cardsPerUnit)} · ${r.ctrl.cardName}` : r.ctrl.name)}</td><td>${k.ports.length} / ${r.ctrl.ports}</td><td>${fmt(k.px)}</td><td>${fmt(k.pct * 100, 1)}%</td><td>${k.regionW}×${k.regionH}</td></tr>`).join("");
      $("panel-legend").innerHTML = `${LLH}<h3>Controllers</h3><table><tr><th>Unit</th><th>Model</th><th>Ports used</th><th>Pixels</th><th>% capacity</th><th>Region px</th></tr>${ctl}</table>
        <h3>Data chains (home run = START cabinet)</h3><table><tr><th>Chain</th><th>Controller</th><th>Port</th><th>Cabinets</th><th>Start → End</th><th>Pixels</th><th>% of port</th></tr>${rows}</table>`;
    } else {
      const rows = r.power.circuits.map((k) => {
        const runs = k.runs.map((id) => r.power.runs[id]);
        return runs.map((ru, i) => { const s = ru.cells[0], e = ru.cells[ru.cells.length - 1];
          return `<tr>${i === 0 ? `<td rowspan="${runs.length}"><span class="sw" style="background:${P[(k.index - 1) % P.length]}"></span><b>CKT ${k.index}</b><br><small>${k.receptacle} · ${fmt(k.maxW)} W · ${fmt(k.amps, 1)} A · ${fmt(k.pctBreaker * 100, 0)}% of ${r.power.breakerA} A @${r.power.volts}V</small></td>` : ""}<td><b>${ru.label}</b></td><td>${ru.cells.length}</td><td>C${s[0]}-R${s[1]} → C${e[0]}-R${e[1]}</td><td>${fmt(ru.maxW)} W</td><td>${fmt(ru.load / r.power.volts, 2)} A</td></tr>`; }).join(""); }).join("");
      $("panel-legend").innerHTML = `${lineLegendHtml(r, "power", true)}<p class="tiny">Runs on the same circuit share one ${r.power.breakerA} A (${r.power.volts} V) breaker via a duplex (2 runs) or quad (3–4 runs) receptacle. Amps use the ${r.cfg.absenFactor ? "Absen design load (W ÷ 0.9 PF × 1.15)" : "datasheet max W"}. Dash style: A solid · B dashed · C dotted · D dash-dot.</p>
        <table><tr><th>Circuit</th><th>Run</th><th>Cabinets</th><th>Start → End</th><th>Max W</th><th>Design A</th></tr>${rows}</table>`;
    }
  }

  function tag(src) { if (src === "derived") src = "estimated"; return `<span class="tag ${src}">${{ manual: "MANUAL", datasheet: "DATASHEET", estimated: "ESTIMATED", calc: "CALC", nec: "NEC CALC", configurator: "CONFIGURATOR" }[src] || src}</span>`; }
  App.tag = tag; App.esc = esc; App.fmt = fmt;
  function renderManuals() {
    renderManualsStock();
    if (App.res.mixed && !App.mixEdit) $("panel-manuals").insertAdjacentHTML("afterbegin", window.IVSMixedUI.manualsExtra(App));
  }
  function renderManualsStock() {
    if (isSam()) { $("panel-manuals").innerHTML = window.IVSSamUI.manuals(App); return; }
    const r = App.res, cab = r.cab, ctrl = r.ctrl, d = r.derived, src = App.cat.sources;
    const pv = (k) => (cab.prov && cab.prov[k]) || "datasheet";
    const link = (k) => src[k] ? `<li><a href="${esc(src[k].url)}" target="_blank" rel="noopener">${esc(src[k].title)}</a></li>` : "";
    $("panel-manuals").innerHTML = `
      <h3>${esc(cab.name)} — official documents</h3><ul>${cab.sources.map(link).join("")}</ul>
      <h3>NovaStar ${esc(ctrl.name)}</h3><ul>${link(ctrl.source)}</ul><p class="tiny">${esc(ctrl.notes)} ${tag("datasheet")}</p>
      ${ctrl.modular ? `<p class="tiny"><b>Modular chassis:</b> ports, pixel load and max width/height are per output card (${esc(ctrl.cardName)}). Data labels C1, C2… are cards; one ${esc(ctrl.unitName)} holds up to ${ctrl.cardsPerUnit} cards. ${tag("datasheet")}</p>` : ""}
      <h3>Cabinet spec (per panel)</h3>
      <table>
      <tr><td>Dimensions</td><td>${cab.wMm}×${cab.hMm}×${cab.dMm} mm (${fmt(cab.wMm / 25.4, 2)}×${fmt(cab.hMm / 25.4, 2)}×${fmt(cab.dMm / 25.4, 2)} in)</td><td>${tag(pv("dims"))}</td></tr>
      <tr><td>Pixels / pitch</td><td>${cab.pxW}×${cab.pxH} px · ${cab.pitch} mm</td><td>${tag(pv("pixels"))}</td></tr>
      <tr><td>Weight</td><td>${cab.kg} kg / ${cab.lbs} lb</td><td>${tag(pv("weight"))}${pv("lbs") === "calc" ? " " + tag("calc") + "<small> (lb)</small>" : ""}</td></tr>
      <tr><td>Brightness / refresh</td><td>${cab.brightness != null ? cab.brightness + " nit" : "—"} · ${cab.refreshHz != null ? fmt(cab.refreshHz) + " Hz" : "—"}</td><td>${tag(pv("brightness"))}</td></tr>
      <tr><td>Power W/m² max/avg</td><td>${cab.wM2Max} / ${cab.wM2Avg}</td><td>${tag(pv("power"))}</td></tr>
      <tr><td>Power per panel max/avg</td><td>${fmt(d.maxW, 1)} / ${fmt(d.avgW, 1)} W</td><td>${tag("calc")}</td></tr>
      <tr><td>Heat per panel max/avg</td><td>${fmt(d.btuMax, 0)} / ${fmt(d.btuAvg, 0)} BTU/h</td><td>${tag("calc")}</td></tr>
      <tr><td>LED / voltage</td><td>${esc(cab.led)} · ${esc(cab.voltage)}</td><td>${tag(pv("led"))}</td></tr>
      <tr><td>Maintenance</td><td>${esc(cab.maint)}</td><td>${tag(pv("maint"))}</td></tr>
      <tr><td>Cabinets per main cable @110/120 V</td><td>${d.run110}</td><td>${tag(d.run110Src)}</td></tr>
      <tr><td>Cabinets per main cable @220 V (Absen published)</td><td>${d.run220Src === "manual" ? d.run220 : "—"}</td><td>${tag(d.run220Src)}</td></tr>
      <tr><td>Cabinets per main cable @208 V</td><td>${d.run208}</td><td>${d.run220Src === "manual" ? tag("calc") : tag("estimated")}</td></tr>
      <tr><td>Cabinets per ${r.power.breakerA} A circuit @${r.power.volts}V</td><td>${r.power.capCircuit} (${fmt(r.power.loadPer, 1)} ${r.cfg.absenFactor ? "VA" : "W"} each vs ${fmt(r.power.circuitLimit)} W)</td><td>${tag("nec")}</td></tr>
      <tr><td>Max px per data port</td><td>${fmt(r.data.portPx)} (min of NovaStar ${fmt(r.cfg.bitDepth === 10 ? ctrl.port10 : ctrl.port8)} & Absen ${fmt(App.cat.rules.absenPortMaxPx)})</td><td>${tag("manual")}</td></tr>
      </table>
      <h3>Power cascade rule</h3><p>${esc(cab.runNote)}</p>${cab.run220Note ? `<p>${esc(cab.run220Note)}</p>` : ""}
      <h3>Data cascade rule</h3><p>${esc(cab.dataNote)}</p>
      <h3>Field wiring notes</h3><ul>${cab.wiringNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      <h3>Electrical basis</h3><ul>
        <li>${r.power.volts} VAC, ${r.power.breakerA} A branch circuits. NEC continuous-load rule: load ≤ 80% of breaker = <b>${fmt(Math.round(r.power.volts * r.power.breakerA * 0.8))} W</b> (toggle allows ${fmt(r.power.volts * r.power.breakerA)} W).</li>
        <li>Cabinets per main power cable at ${r.power.volts} V: <b>${r.power.runCap}</b> (${r.power.runSrc === "manual"
          ? (r.power.volts === 208 ? `Absen published ${d.run220} at 220 V, scaled × 208/220 (floored) so cable amperage stays within Absen's rating` : "published by Absen")
          : "ESTIMATED — Absen publishes no figure for this model; confirm with Absen"}).</li>
        <li>At 208 V the planner scales Absen's published 220 V cabinets-per-cable cap by 208/220 (floored) so cable amperage stays within Absen's rating. Models without a published 220 V cap use the conservative 1,340.18 W cable budget (1,417.5 W × 208/220).</li>
        <li>Absen KLCOB V2 manual §4.1 distribution formula: design power = active power ÷ power factor (0.9) × 1.15 coefficient. On by default.</li>
        <li>Datasheet power tolerance is ±15%. Final circuit design must be confirmed by the electrician of record.</li></ul>
      <p class="tiny">Tags: ${tag("datasheet")} official datasheet · ${tag("manual")} official manual · ${tag("estimated")} not published — conservative estimate, confirm with Absen · ${tag("calc")} arithmetic on official values · ${tag("nec")} code calculation.</p>`;
  }

  /* ---------- splash + update check ---------- */
  const CFG = window.IVS_CONFIG || {};
  function cmpVer(a, b) { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; }
  function setStatus(txt, cls) { const st = $("spStatus"); st.textContent = txt; st.className = "splash-status" + (cls ? " " + cls : ""); }
  function dismissSplash() {
    const sp = $("splash"); if (!sp || sp.classList.contains("out")) return;
    sp.classList.add("out"); document.removeEventListener("keydown", dismissSplash, true);
    setTimeout(() => { sp.classList.add("hidden"); if (App.res) App.fit(); }, 450);
  }
  function initSplash() {
    const sp = $("splash"); $("spVer").textContent = "connectION v" + CFG.APP_VERSION;
    if (SW() || /[?#&]nosplash\b/.test(location.search + location.hash)) { sp.classList.add("hidden"); return; }
    sp.addEventListener("pointerdown", (e) => { if (e.target.closest("#spReload")) return; dismissSplash(); });
    sp.addEventListener("click", (e) => { if (e.target.closest("#spReload")) return; dismissSplash(); });
    document.addEventListener("keydown", dismissSplash, true);
    sp.focus({ preventScroll: true });
    $("spReload").addEventListener("click", (e) => { e.stopPropagation(); applyAppUpdate(); });
  }
  let pendingUpdate = null;
  function offerUpdate(label) {
    pendingUpdate = label || true; setStatus(label || "A newer version is ready.", "warn"); $("spReload").classList.remove("hidden");
    App.toast && App.toast("Update available — open the start screen or reload to apply.", 4000);
  }
  async function applyAppUpdate() {
    setStatus("Updating…");
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) {
        const done = new Promise((res) => { navigator.serviceWorker.addEventListener("controllerchange", res, { once: true }); setTimeout(res, 6000); });
        if (reg.waiting) reg.waiting.postMessage("SKIP_WAITING");
        await reg.update().catch(() => { });
        await done;
      }
    } catch (e) { /* fall through to reload */ }
    location.reload();
  }
  async function checkForUpdates(refresh) {
    const ver = CFG.APP_VERSION;
    setStatus("Checking for updates…");
    const vp = (async () => { // app version check runs in parallel with the background catalog refresh
      const swp = ("serviceWorker" in navigator && location.protocol !== "file:") ? navigator.serviceWorker.getRegistration().then((r) => r && r.update().catch(() => { })) : Promise.resolve();
      const vr = await fetch((CFG.VERSION_URL || "version.json") + "?t=" + Date.now(), { cache: "no-store" });
      if (!vr.ok) throw new Error("HTTP " + vr.status);
      const remote = await vr.json(); await swp; return remote;
    })();
    vp.catch(() => { });
    const rf = await refresh;
    renderCatalogStatus();
    if (navigator.onLine === false || (rf && rf.ok === false && App.catMeta.from === "saved")) { setStatus("Offline (cached v" + ver + ")", "warn"); return; }
    try {
      const remote = await vp;
      const catChanged = rf && rf.changed && rf.prevVersion;
      if (cmpVer(remote.version, ver) > 0) { offerUpdate("Update available — v" + remote.version + ". Tap to reload"); $("spReload").textContent = "Update available — v" + remote.version + ". Tap to reload"; }
      else if (catChanged) setStatus("Catalog updated: v" + rf.prevVersion + " → v" + App.cat.version + " (applied). App up to date (v" + ver + ")", "ok");
      else setStatus("Up to date (v" + ver + ")", "ok");
    } catch (e) { setStatus("Offline (cached v" + ver + ")", "warn"); }
  }
  function watchServiceWorker() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    navigator.serviceWorker.register("sw.js").then((reg) => {
      reg.addEventListener("updatefound", () => {
        const w = reg.installing; if (!w || !navigator.serviceWorker.controller) return;
        w.addEventListener("statechange", () => { if (w.state === "installed" || w.state === "activated") { if (!pendingUpdate) { offerUpdate("Update available — Tap to reload"); } } });
      });
    }).catch(() => { });
  }

  /* ---------- boot ---------- */
  async function boot() {
    const sw = window.IVSSytewise ? IVSSytewise.parseLaunch() : null;
    initSplash();
    if (sw && sw.active) {
      // Sytewise fixture session: defaults → saved fixture config (unless new) → this tab's edits → hash.
      if (!sw.isNew) applyState(sw.config);
      applyState(IVSSytewise.loadScoped());
    } else {
      try { const saved = JSON.parse(localStorage.getItem("ivs.state") || "null"); if (saved) { if (saved.volts == null) saved.volts = saved.samBasis === "cfg208" ? 208 : 120; delete saved.samBasis; Object.assign(App.state, saved); if (saved.mode) App.mode = saved.mode; } } catch (e) { }
    }
    readHash();
    sweepStorage();
    const override = new URLSearchParams(location.search).get("catalog");
    const hostedUrl = override || CFG.CATALOG_URL || BUNDLED_URL;
    let loaded;
    try { loaded = override ? await loadOverride(override) : await loadLocal(hostedUrl); }
    catch (e) { $("banner").textContent = e.message; $("banner").classList.remove("hidden"); setStatus("Catalog unavailable — check connection", "warn"); return; }
    App.cat = loaded.cat; App.catMeta = loaded;
    /* The mix-only cabinets come from the bundled copy (service-worker cache). Only wait for them when the saved wall already uses substitutions. */
    const mx = App.state.mix, usesMix = !!(mx && mx.on && (Object.keys(mx.cols || {}).length || Object.keys(mx.rows || {}).length));
    const supP = supplementMixData(App.cat, loaded.from);
    if (usesMix) loaded.mixSupplement = await supP;
    else supP.then((sup) => { if (sup && App.catMeta === loaded) { loaded.mixSupplement = sup; renderCatalogStatus(); } });
    renderCatalogStatus();
    App.update = update; App.rerender = () => { renderSvg(); renderSummary(); window.IVSMixedUI.renderBar(App); };
    App.saveState = () => { writeHash(); };
    if (sw && sw.active) {
      const s = App.state;
      if (!App.cat.cabinets.some((c) => c.id === s.cabId)) console.warn("[connectION→Sytewise] cabId not in catalog, falling back:", s.cabId);
      if (!App.cat.controllers.some((c) => c.id === s.ctrlId)) console.warn("[connectION→Sytewise] ctrlId not in catalog, falling back:", s.ctrlId);
    }
    buildControls(); bindPanZoom(); setMode(App.mode); update(true);
    if (sw && sw.active) IVSSytewise.renderPanel(App);
    App.sytewisePayload = () => window.IVSSytewise ? IVSSytewise.buildPayload(App) : null;
    App.ready = true;
    watchServiceWorker();
    const refresh = (override || hostedUrl === BUNDLED_URL) ? Promise.resolve({ ok: true, changed: false }) : refreshCatalog(loaded, hostedUrl);
    checkForUpdates(refresh);
  }
  document.addEventListener("DOMContentLoaded", boot);
})();
