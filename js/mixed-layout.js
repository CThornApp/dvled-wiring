/* connectION — mixed cabinet sizes: brand-neutral grid model + dispatcher.
 * The wall is still entered as whole cabinets (cols × rows). Whole columns or rows can then be switched to a
 * smaller cabinet of the same product (same catalog mixGroup = same brand, series and pixel pitch).
 * Rules (Chas, Dec 2026):
 *   - changing a COLUMN only offers cabinets whose HEIGHT (mm and px) matches the full-size cabinet
 *   - changing a ROW only offers cabinets whose WIDTH (mm and px) matches the full-size cabinet
 *   - the full-size cabinet is always offered, so a row/column can be reset
 *   - a changed row crossing a changed column needs a cabinet with the column's width AND the row's height;
 *     if the product has none, that cell is a CONFLICT (warned, never invented)
 * No wiring rules live here: Absen → mixed-absen.js (NovaStar), Samsung → mixed-samsung.js. With no
 * substitutions the stock engine (engine.js) is called unchanged. */
(function (root) {
  "use strict";
  const isNode = typeof module !== "undefined" && module.exports;
  const Engine = isNode ? require("./engine.js") : root.IVSEngine;
  const brandOf = (x) => (x && x.brand) || "absen";

  function emptyMix() { return { on: false, cols: {}, rows: {} }; }
  function hasSubs(mix) { return !!(mix && mix.on && (Object.keys(mix.cols || {}).length || Object.keys(mix.rows || {}).length)); }

  /* All cabinets of the same product family (incl. the base), base first. */
  function groupOf(cat, base) {
    if (!base || !base.mixGroup) return [base].filter(Boolean);
    const g = cat.cabinets.filter((c) => c.mixGroup === base.mixGroup && brandOf(c) === brandOf(base));
    return [base].concat(g.filter((c) => c.id !== base.id));
  }
  /* axis "col": substitute cabinets for whole columns (height must match). axis "row": whole rows (width must match). */
  function candidates(cat, base, axis) {
    const offered = [], excluded = [];
    groupOf(cat, base).forEach((c) => {
      if (c.id === base.id) { offered.push(c); return; }
      const ok = axis === "col" ? (c.hMm === base.hMm && c.pxH === base.pxH) : (c.wMm === base.wMm && c.pxW === base.pxW);
      if (ok) offered.push(c);
      else excluded.push({ cab: c, why: axis === "col" ? `${c.hMm} mm tall — column cabinets must be ${base.hMm} mm tall` : `${c.wMm} mm wide — row cabinets must be ${base.wMm} mm wide` });
    });
    return { offered, excluded };
  }

  /* Drop substitutions that no longer apply (column/row out of range, cabinet not in this product's group or wrong axis). */
  function sanitize(cat, base, cols, rows, mix) {
    const m = { on: !!(mix && mix.on), cols: {}, rows: {} }; if (!mix) return m;
    const okC = new Set(candidates(cat, base, "col").offered.map((c) => c.id)), okR = new Set(candidates(cat, base, "row").offered.map((c) => c.id));
    Object.keys(mix.cols || {}).forEach((k) => { const c = +k; if (c >= 1 && c <= cols && okC.has(mix.cols[k]) && mix.cols[k] !== base.id) m.cols[c] = mix.cols[k]; });
    Object.keys(mix.rows || {}).forEach((k) => { const r = +k; if (r >= 1 && r <= rows && okR.has(mix.rows[k]) && mix.rows[k] !== base.id) m.rows[r] = mix.rows[k]; });
    return m;
  }

  /* Resolve every grid cell to a cabinet. Coordinates as in calc.js: c 1..cols left→right (front view), r 1..rows bottom→top. */
  function resolve(cat, base, cols, rows, mix) {
    const byId = (id) => cat.cabinets.find((c) => c.id === id);
    const g = groupOf(cat, base);
    const colCab = [], rowCab = [], colW = [], rowH = [], colPxW = [], rowPxH = [];
    for (let c = 1; c <= cols; c++) { const x = mix && mix.cols && mix.cols[c] ? byId(mix.cols[c]) : null; colCab[c] = x; colW[c] = x ? x.wMm : base.wMm; colPxW[c] = x ? x.pxW : base.pxW; }
    for (let r = 1; r <= rows; r++) { const x = mix && mix.rows && mix.rows[r] ? byId(mix.rows[r]) : null; rowCab[r] = x; rowH[r] = x ? x.hMm : base.hMm; rowPxH[r] = x ? x.pxH : base.pxH; }
    const cell = {}, conflicts = [];
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) {
      let cab;
      if (colCab[c] && rowCab[r]) cab = g.find((x) => x.wMm === colW[c] && x.hMm === rowH[r] && x.pxW === colPxW[c] && x.pxH === rowPxH[r]) || null;
      else cab = colCab[c] || rowCab[r] || base;
      if (!cab) conflicts.push([c, r]);
      cell[c + "," + r] = cab;
    }
    const wMm = colW.slice(1).reduce((a, b) => a + b, 0), hMm = rowH.slice(1).reduce((a, b) => a + b, 0);
    const counts = {}; Object.values(cell).forEach((cab) => { if (cab) counts[cab.id] = (counts[cab.id] || 0) + 1; });
    const full = counts[base.id] || 0, total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { base, cols, rows, colCab, rowCab, colW, rowH, colPxW, rowPxH, cell, conflicts, wMm, hMm,
      unitsW: wMm / base.wMm, unitsH: hMm / base.hMm, counts, fullCount: full, smallCount: total - full, total,
      changedCols: Object.keys((mix && mix.cols) || {}).map(Number).sort((a, b) => a - b), changedRows: Object.keys((mix && mix.rows) || {}).map(Number).sort((a, b) => a - b) };
  }

  const fmtU = (x) => (Math.round(x * 100) / 100).toString();
  function describe(cat, L) {
    const byId = (id) => cat.cabinets.find((c) => c.id === id);
    const parts = Object.keys(L.counts).map((id) => { const c = byId(id); return `${L.counts[id]}× ${c.name}${id === L.base.id ? " (full size)" : ` (${c.wMm}×${c.hMm} mm)`}`; });
    return { parts, sizeUnits: `${fmtU(L.unitsW)} × ${fmtU(L.unitsH)}`, text: parts.join(" + ") };
  }

  function compute(cat, cfg, mix) {
    if (!hasSubs(mix)) return Engine.computeWall(cat, cfg); // switch off, or on with no substitutions → stock engine, byte-for-byte
    const base = cat.cabinets.find((c) => c.id === cfg.cabId);
    const cols = Math.max(1, cfg.cols | 0), rows = Math.max(1, cfg.rows | 0);
    const m = sanitize(cat, base, cols, rows, mix);
    if (!hasSubs(m)) return Engine.computeWall(cat, cfg);
    const L = resolve(cat, base, cols, rows, m);
    if (L.conflicts.length) throw new Error(`No ${base.series || base.name} cabinet fits ${L.conflicts.map(([c, r]) => `C${c}-R${r}`).join(", ")} (a changed column crosses a changed row). Reset one of them.`);
    const brand = brandOf(base), sub = Engine.catFor(cat, brand);
    const M = isNode ? require(brand === "samsung" ? "./mixed-samsung.js" : "./mixed-absen.js") : (brand === "samsung" ? root.IVSMixedSamsung : root.IVSMixedAbsen);
    const res = M.compute(sub, cfg, L);
    res.mixed = Object.assign({ layout: L, mix: m }, describe(cat, L), { notes: res.mixedNotes || [] });
    res.layout = { colW: L.colW, rowH: L.rowH };
    return res;
  }
  function recommend(cat, cfg, mix) {
    if (!hasSubs(mix)) return Engine.recommendController(cat, cfg);
    const base = cat.cabinets.find((c) => c.id === cfg.cabId), brand = brandOf(base), sub = Engine.catFor(cat, brand);
    const M = isNode ? require(brand === "samsung" ? "./mixed-samsung.js" : "./mixed-absen.js") : (brand === "samsung" ? root.IVSMixedSamsung : root.IVSMixedAbsen);
    const L = resolve(cat, base, cfg.cols, cfg.rows, sanitize(cat, base, cfg.cols, cfg.rows, mix));
    if (L.conflicts.length) return [];
    return M.recommend(sub, cfg, L);
  }

  const api = { emptyMix, hasSubs, groupOf, candidates, sanitize, resolve, describe, compute, recommend };
  if (isNode) module.exports = api; else root.IVSMixed = api;
})(typeof self !== "undefined" ? self : this);
