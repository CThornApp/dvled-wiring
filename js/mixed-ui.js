/* connectION — mixed cabinet-size editor UI (switch, grid editor, substitute dialog, Done / Edit cabinets, summary blocks).
 * Brand-neutral: wiring always comes from IVSMixed → mixed-absen.js or mixed-samsung.js (or the stock engine when nothing is changed). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const fmt = (n, d = 0) => (n == null || !isFinite(n)) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const f1 = (n) => Math.round(n * 10) / 10;
  const units = (x) => String(Math.round(x * 100) / 100);
  const SUBCOL = ["#c98a00", "#0f8f7e", "#8a4fd1", "#c2410c", "#2563eb", "#be185d"];
  const UI = window.IVSMixedUI = { axis: "col", sel: new Set() };

  const base = (App) => App.cat.cabinets.find((c) => c.id === App.state.cabId);
  const layout = (App) => window.IVSMixed.resolve(App.cat, base(App), App.state.cols, App.state.rows, App.state.mix);
  function colorOf(App, cab) {
    if (!cab) return "#7f1d1d";
    if (cab.id === App.state.cabId) return "#2b3d52";
    const g = window.IVSMixed.groupOf(App.cat, base(App)); const i = g.findIndex((c) => c.id === cab.id);
    return SUBCOL[(Math.max(1, i) - 1) % SUBCOL.length];
  }

  /* ---------- editor diagram ---------- */
  UI.editorSvg = function (App) {
    const L = layout(App), B = L.base, cols = L.cols, rows = L.rows;
    const bs = Math.min(B.wMm, B.hMm), fs = bs * 0.12, sw = bs * 0.02;
    const mL = bs * 0.7, mT = bs * 0.55, mB = bs * 1.25, mR = bs * 1.0;
    const colX = [], rowY = []; let a = 0; for (let c = 1; c <= cols; c++) { colX[c] = a; a += L.colW[c]; } a = 0; for (let r = rows; r >= 1; r--) { rowY[r] = a; a += L.rowH[r]; }
    const totW = Math.max(mL + L.wMm + mR, mL + fs * 30), totH = mT + L.hMm + mB;
    const X = (c) => mL + colX[c], Y = (r) => mT + rowY[r];
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(totW)} ${f1(totH)}" font-family="Helvetica, Arial, sans-serif" data-w="${f1(totW)}" data-h="${f1(totH)}" class="mixeditor">`,
      `<defs><pattern id="mixHatch" width="${f1(bs * 0.12)}" height="${f1(bs * 0.12)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${f1(bs * 0.06)}" height="${f1(bs * 0.12)}" fill="#ff1744" fill-opacity="0.55"/></pattern></defs>`,
      `<rect x="0" y="0" width="${f1(totW)}" height="${f1(totH)}" fill="#0d1117"/>`];
    const isSel = (c, r) => UI.axis === "col" ? UI.sel.has(c) : UI.sel.has(r);
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) {
      const cab = L.cell[c + "," + r], W = L.colW[c], H = L.rowH[r], x = X(c), y = Y(r), sel = isSel(c, r);
      const k = Math.min(1, Math.max(0.5, Math.min(W, H) / bs)), f = fs * k;
      out.push(`<g class="mcell" data-mix="${c},${r}" style="cursor:pointer"><rect x="${f1(x + sw * 0.5)}" y="${f1(y + sw * 0.5)}" width="${f1(W - sw)}" height="${f1(H - sw)}" rx="${f1(bs * 0.03)}" fill="${cab ? colorOf(App, cab) : "url(#mixHatch)"}" fill-opacity="${cab ? 0.85 : 1}" stroke="${sel ? "#ffd400" : "#56606b"}" stroke-width="${f1(sel ? sw * 2.2 : sw * 0.6)}"/>`);
      if (cab) out.push(`<text x="${f1(x + W / 2)}" y="${f1(y + H / 2 + f * 0.35)}" font-size="${f1(f * 0.95)}" font-weight="700" fill="#fff" text-anchor="middle">${cab.wMm}×${cab.hMm}</text>`);
      else out.push(`<text x="${f1(x + W / 2)}" y="${f1(y + H / 2 + f * 0.4)}" font-size="${f1(f * 1.3)}" font-weight="900" fill="#fff" text-anchor="middle">!</text>`);
      out.push(`<text x="${f1(x + W - bs * 0.05)}" y="${f1(y + H - bs * 0.05)}" font-size="${f1(f * 0.62)}" fill="#e8edf2" fill-opacity="0.7" text-anchor="end">C${c}-R${r}</text></g>`);
    }
    // selection overlays + tappable headers
    for (let c = 1; c <= cols; c++) {
      const sel = UI.axis === "col" && UI.sel.has(c), ch = L.colCab[c];
      out.push(`<g class="mhead" data-mixcol="${c}" style="cursor:pointer"><rect x="${f1(X(c) + sw)}" y="${f1(mT - fs * 1.7)}" width="${f1(L.colW[c] - sw * 2)}" height="${f1(fs * 1.45)}" rx="${f1(fs * 0.3)}" fill="${sel ? "#ffd400" : ch ? colorOf(App, ch) : "#30363d"}"/>` +
        `<text x="${f1(X(c) + L.colW[c] / 2)}" y="${f1(mT - fs * 0.62)}" font-size="${f1(fs * (L.colW[c] < bs ? 0.75 : 0.95))}" font-weight="800" fill="${sel ? "#000" : "#fff"}" text-anchor="middle">C${c}</text></g>`);
    }
    for (let r = 1; r <= rows; r++) {
      const sel = UI.axis === "row" && UI.sel.has(r), rh = L.rowCab[r];
      out.push(`<g class="mhead" data-mixrow="${r}" style="cursor:pointer"><rect x="${f1(sw)}" y="${f1(Y(r) + sw)}" width="${f1(mL - sw * 3)}" height="${f1(L.rowH[r] - sw * 2)}" rx="${f1(fs * 0.3)}" fill="${sel ? "#ffd400" : rh ? colorOf(App, rh) : "#30363d"}"/>` +
        `<text x="${f1(mL / 2)}" y="${f1(Y(r) + L.rowH[r] / 2 + fs * 0.35)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="${sel ? "#000" : "#fff"}" text-anchor="middle">R${r}</text></g>`);
    }
    const y0 = mT + L.hMm + fs * 1.4;
    out.push(`<text x="${f1(mL)}" y="${f1(y0)}" font-size="${f1(fs)}" font-weight="700" fill="#ffb000">CABINET EDITOR — FRONT VIEW · ${esc(B.name)} · ${cols}×${rows} entered → ${units(L.unitsW)} × ${units(L.unitsH)} full-cabinet units</text>`);
    out.push(`<text x="${f1(mL)}" y="${f1(y0 + fs * 1.4)}" font-size="${f1(fs * 0.85)}" fill="#e8edf2">Width ${fmt(L.wMm)} mm (${fmt(L.wMm / 304.8, 2)} ft) · Height ${fmt(L.hMm)} mm (${fmt(L.hMm / 304.8, 2)} ft) · ${L.fullCount} full-size + ${L.smallCount} smaller cabinets${L.conflicts.length ? ` · ${L.conflicts.length} cell(s) with NO matching cabinet` : ""}</text>`);
    out.push(`<text x="${f1(mL)}" y="${f1(y0 + fs * 2.6)}" font-size="${f1(fs * 0.75)}" fill="#9aa7b4">Tap a cabinet or a ${UI.axis === "col" ? "column header (C…)" : "row header (R…)"} to select whole ${UI.axis === "col" ? "columns" : "rows"}, then “Change selected”. Press DONE to generate wiring.</text>`);
    out.push(`</svg>`);
    return out.join("");
  };

  /* ---------- editor bar ---------- */
  UI.renderBar = function (App) {
    const bar = $("mixBar"), on = App.state.mix && App.state.mix.on;
    $("btnEditCabs").classList.toggle("hidden", !(on && !App.mixEdit));
    document.body.classList.toggle("mix-editing", !!App.mixEdit);
    if (!App.mixEdit) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
    const L = layout(App), selList = [...UI.sel].sort((a, b) => a - b), pre = UI.axis === "col" ? "C" : "R";
    const g = window.IVSMixed.groupOf(App.cat, L.base);
    bar.classList.remove("hidden");
    bar.innerHTML = `<div class="mixrow"><b class="mixttl">CABINET EDITOR</b>
        <div class="seg mixseg" role="group" aria-label="Select"><button type="button" data-axis="col" class="${UI.axis === "col" ? "on" : ""}" aria-pressed="${UI.axis === "col"}">Columns</button><button type="button" data-axis="row" class="${UI.axis === "row" ? "on" : ""}" aria-pressed="${UI.axis === "row"}">Rows</button></div>
        <span class="mixsel" id="mixSelTxt">${selList.length ? `Selected: ${selList.map((i) => pre + i).join(", ")}` : `No ${UI.axis === "col" ? "columns" : "rows"} selected`}</span></div>
      <div class="mixrow"><button type="button" class="pill" id="mixChange" ${selList.length ? "" : "disabled"}>Change selected…</button>
        <button type="button" class="pill" id="mixClear" ${selList.length ? "" : "disabled"}>Clear selection</button>
        <button type="button" class="pill" id="mixResetAll" ${L.changedCols.length || L.changedRows.length ? "" : "disabled"}>Reset all to full size</button>
        <button type="button" class="pill primary mixdone" id="mixDone">✓ DONE — generate wiring</button></div>
      ${g.length < 2 ? `<div class="mixwarn">No smaller cabinets are on record for ${esc(L.base.name)}. The wall will use full-size cabinets only.</div>` : ""}
      ${L.conflicts.length ? `<div class="mixwarn">⚠ ${L.conflicts.length} cell(s) where a changed column crosses a changed row (${L.conflicts.slice(0, 6).map(([c, r]) => `C${c}-R${r}`).join(", ")}${L.conflicts.length > 6 ? "…" : ""}): ${esc(L.base.series || L.base.name)} has no ${L.colW[L.conflicts[0][0]]}×${L.rowH[L.conflicts[0][1]]} mm cabinet. Reset the row or the column before pressing DONE.</div>` : ""}`;
    bar.querySelectorAll("[data-axis]").forEach((b) => b.onclick = () => { if (UI.axis !== b.dataset.axis) { UI.axis = b.dataset.axis; UI.sel.clear(); App.rerender(); } });
    $("mixChange").onclick = () => UI.openDialog(App);
    $("mixClear").onclick = () => { UI.sel.clear(); App.rerender(); };
    $("mixResetAll").onclick = () => { App.state.mix.cols = {}; App.state.mix.rows = {}; UI.sel.clear(); App.rerender(); App.saveState(); };
    $("mixDone").onclick = () => UI.done(App);
  };

  UI.tap = function (App, el) {
    let idx = null;
    if (el.dataset.mixcol) { if (UI.axis !== "col") { UI.axis = "col"; UI.sel.clear(); } idx = +el.dataset.mixcol; }
    else if (el.dataset.mixrow) { if (UI.axis !== "row") { UI.axis = "row"; UI.sel.clear(); } idx = +el.dataset.mixrow; }
    else if (el.dataset.mix) { const [c, r] = el.dataset.mix.split(",").map(Number); idx = UI.axis === "col" ? c : r; }
    if (idx == null) return;
    if (UI.sel.has(idx)) UI.sel.delete(idx); else UI.sel.add(idx);
    App.rerender();
  };

  /* ---------- substitute dialog ---------- */
  UI.openDialog = function (App) {
    const B = base(App), axis = UI.axis, list = [...UI.sel].sort((a, b) => a - b); if (!list.length) return;
    const { offered, excluded } = window.IVSMixed.candidates(App.cat, B, axis);
    const map = axis === "col" ? App.state.mix.cols : App.state.mix.rows;
    const curIds = [...new Set(list.map((i) => map[i] || B.id))], cur = curIds.length === 1 ? curIds[0] : null;
    const pre = axis === "col" ? "C" : "R", what = axis === "col" ? (list.length > 1 ? "columns" : "column") : (list.length > 1 ? "rows" : "row");
    const rule = axis === "col" ? `Column cabinets must be ${B.hMm} mm (${B.pxH} px) tall to match the cabinets beside them.` : `Row cabinets must be ${B.wMm} mm (${B.pxW} px) wide to match the cabinets above and below.`;
    $("mixCard").innerHTML = `<button class="iconbtn close" id="mixDlgX" aria-label="Close">✕</button>
      <h2>Change ${list.length} ${what}: ${list.map((i) => pre + i).join(", ")}</h2>
      <p class="tiny">${esc(rule)}</p>
      <div class="mixopts" role="radiogroup">${offered.map((c) => `<label class="mixopt"><input type="radio" name="mixPick" value="${esc(c.id)}" ${c.id === cur ? "checked" : ""}>
          <span><b>${esc(c.name)}</b>${c.id === B.id ? ` <span class="tag manual">ORIGINAL FULL SIZE — reset</span>` : ""}<br>
          <small>${c.wMm}×${c.hMm} mm · ${c.pxW}×${c.pxH} px${c.kg != null ? ` · ${c.kg} kg` : ""}${c.powerChainUnknown ? " · power chain uses the full-size cabinet count; circuit load is its share of a full cabinet" : ""}${c.chain110 != null ? ` · ${c.chain110} per daisy chain @110 V / ${c.chain220} @220 V` : ""}</small></span></label>`).join("")}</div>
      ${offered.length < 2 ? `<p class="warn">No smaller cabinet of this product fits a changed ${axis === "col" ? "column" : "row"}.</p>` : ""}
      ${excluded.length ? `<details class="mixexcl"><summary>Not offered (${excluded.length})</summary><ul>${excluded.map((x) => `<li><b>${esc(x.cab.name)}</b> — ${esc(x.why)}</li>`).join("")}</ul></details>` : ""}
      <div class="mixdlgbtns"><button class="pill" id="mixDlgCancel">Cancel</button><button class="pill primary" id="mixDlgApply">Apply to ${list.length} ${what}</button></div>`;
    $("mixDlg").classList.remove("hidden");
    const close = () => $("mixDlg").classList.add("hidden");
    $("mixDlgX").onclick = close; $("mixDlgCancel").onclick = close;
    $("mixDlg").onclick = (e) => { if (e.target.id === "mixDlg") close(); };
    $("mixDlgApply").onclick = () => {
      const pick = $("mixCard").querySelector("input[name=mixPick]:checked"); if (!pick) { App.toast("Pick a cabinet first."); return; }
      list.forEach((i) => { if (pick.value === B.id) delete map[i]; else map[i] = pick.value; });
      close(); UI.sel.clear(); App.rerender(); App.saveState();
    };
  };

  UI.done = function (App) {
    const L = layout(App);
    if (L.conflicts.length) { App.toast(`Can't generate yet: ${L.conflicts.length} cell(s) have no matching cabinet (changed row crosses changed column).`, 5000); return; }
    App.mixEdit = false; UI.sel.clear(); App.update(true);
  };
  UI.edit = function (App) { App.mixEdit = true; UI.sel.clear(); App.update(true); };

  /* ---------- panels ---------- */
  UI.editorSummary = function (App) {
    const L = layout(App), d = window.IVSMixed.describe(App.cat, L);
    return `<h3>Cabinet editor — wiring not generated yet</h3>
      <div class="kv"><div><span>Entered</span><b>${L.cols} × ${L.rows} cabinets</b></div><div><span>Size in full-cabinet units</span><b>${d.sizeUnits}</b></div>
      <div><span>Wall size</span><b>${fmt(L.wMm / 304.8, 2)} × ${fmt(L.hMm / 304.8, 2)} ft (${fmt(L.wMm)} × ${fmt(L.hMm)} mm)</b></div>
      <div><span>Full-size cabinets</span><b>${L.fullCount}</b></div><div><span>Smaller cabinets</span><b>${L.smallCount}</b></div>
      <div><span>Changed columns</span><b>${L.changedCols.length ? L.changedCols.map((c) => "C" + c).join(", ") : "—"}</b></div><div><span>Changed rows</span><b>${L.changedRows.length ? L.changedRows.map((r) => "R" + r).join(", ") : "—"}</b></div></div>
      <ul>${d.parts.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      <p class="tiny">Press <b>DONE</b> to generate data runs, port numbers, power runs, circuit numbers and display specs from the actual cabinets.</p>`;
  };
  UI.mixedSummary = function (App) {
    const r = App.res; if (!r || !r.mixed) return "";
    const M = r.mixed, L = M.layout, S = r.summary;
    const unv = r.power.unverifiedRuns;
    return `<div class="mixsum"><h3>Mixed cabinet sizes</h3>
      <div class="kv"><div><span>Entered</span><b>${L.cols} × ${L.rows} cabinets</b></div><div><span>Size in full-cabinet units</span><b>${M.sizeUnits}</b></div>
      <div><span>Full-size cabinets</span><b>${S.fullCabinets} × ${esc(r.cab.name)} (${r.cab.wMm}×${r.cab.hMm})</b></div>
      <div><span>Smaller cabinets</span><b>${Object.keys(L.counts).filter((id) => id !== r.cab.id).map((id) => { const c = App.cat.cabinets.find((x) => x.id === id); return `${L.counts[id]} × ${esc(c.name)} (${c.wMm}×${c.hMm})`; }).join("<br>") || "0"}</b></div>
      <div><span>Total for pricing</span><b>${S.cabinets} cabinets (small = full price)</b></div>
      <div><span>Changed</span><b>${[].concat(L.changedCols.map((c) => "C" + c), L.changedRows.map((x) => "R" + x)).join(", ")}</b></div></div>
      
      <ul>${M.notes.map((n) => `<li class="tiny">${esc(n)}</li>`).join("")}</ul></div>`;
  };
  UI.legendExtra = function (App) {
    const r = App.res; if (!r || !r.mixed || App.mode !== "power" || !r.power.unverifiedRuns) return "";
    return `<p class="warn">Runs marked UNVERIFIED contain cabinets with no published Absen power-chain limit: ${r.power.runs.filter((x) => x.unverified).map((x) => x.label).join(", ")}. Needs Absen confirmation.</p>`;
  };
  UI.manualsExtra = function (App) {
    const r = App.res; if (!r || !r.mixed) return "";
    const ids = Object.keys(r.mixed.layout.counts).filter((id) => id !== r.cab.id);
    return `<h3>Smaller cabinets used (mixed sizes)</h3><table><tr><th>Cabinet</th><th>mm</th><th>px</th><th>Weight</th><th>Power</th><th>Power chain</th><th>Notes</th></tr>${ids.map((id) => { const c = App.cat.cabinets.find((x) => x.id === id);
      const pw = c.wMax != null ? `${c.wMax} W max` : `${c.wM2Max}/${c.wM2Avg} W/m²`;
      const chain = c.chain110 != null ? `${c.chain110} @110 V / ${c.chain220} @220 V (${c.chainSrc || "manual"})` : "Same cabinet count as the full-size cabinet; circuit load is its share of a full cabinet";
      return `<tr><td>${esc(c.name)}</td><td>${c.wMm}×${c.hMm}</td><td>${c.pxW}×${c.pxH}</td><td>${c.kg != null ? c.kg + " kg" : "—"}</td><td>${pw}</td><td>${chain}</td><td><small>${esc(c.mixNote || c.sandboxNote || c.runNote || "")}</small></td></tr>`; }).join("")}</table>`;
  };
})();
