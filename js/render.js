/* IVS dvLED Wiring Planner — SVG renderer (string output, works in browser & Node). */
(function (root) {
  "use strict";
  const PALETTE = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#00a6c8", "#f032e6", "#8db600",
    "#b8860b", "#008080", "#9a6324", "#800000", "#2f4f9f", "#ff6f61", "#556b2f", "#c71585"];
  const DASH = { A: "", B: "6 3", C: "2 3", D: "8 3 2 3" };
  const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const f1 = (n) => Math.round(n * 10) / 10;

  function colorFor(res, mode, cell) {
    if (mode === "data") { if (cell.dChain == null) return "#777"; return PALETTE[cell.dChain % PALETTE.length]; }
    const run = res.power.runs[cell.pRun]; return PALETTE[(run.circuit - 1) % PALETTE.length];
  }

  function chainsFor(res, mode) {
    if (mode === "data") return (res.data.chains || []).map((ch) => ({ id: ch.id, cells: ch.cells, label: ch.label, color: PALETTE[ch.id % PALETTE.length], dash: "" }));
    return res.power.runs.map((ru) => ({ id: ru.id, cells: ru.cells, label: ru.label, color: PALETTE[(ru.circuit - 1) % PALETTE.length], dash: DASH[ru.letter] || "" }));
  }

  /* opts: { bare:boolean, theme:"dark"|"light", selected:"c,r" } */
  function buildSvg(res, mode, opts) {
    opts = opts || {};
    const theme = opts.theme || "dark";
    const fg = theme === "dark" ? "#e8edf2" : "#111", bg = theme === "dark" ? "#0d1117" : "#ffffff";
    const grid = theme === "dark" ? "#3a4450" : "#9aa4ae";
    const { cols, rows } = res.cfg; const W = res.cab.wMm, H = res.cab.hMm;
    const base = Math.min(W, H);
    const fs = base * 0.105, sw = base * 0.028;
    const mL = opts.bare ? 0 : base * 0.55, mB = opts.bare ? 0 : base * 0.5, mT = opts.bare ? 0 : base * 0.25, mR = opts.bare ? 0 : base * 0.25;
    const totW = mL + cols * W + mR, totH = mT + rows * H + mB;
    const X = (c) => mL + (c - 1) * W, Y = (r) => mT + (rows - r) * H; // top-left of cabinet
    const cx = (c) => X(c) + W / 2, cy = (r) => Y(r) + H / 2;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(totW)} ${f1(totH)}" width="${f1(totW)}" height="${f1(totH)}" font-family="Helvetica, Arial, sans-serif" data-w="${f1(totW)}" data-h="${f1(totH)}">`);
    out.push(`<rect x="0" y="0" width="${f1(totW)}" height="${f1(totH)}" fill="${opts.bare ? "none" : bg}"/>`);
    // cabinets
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) {
      const cell = res.cells[c + "," + r]; const col = colorFor(res, mode, cell);
      const sel = opts.selected === c + "," + r;
      out.push(`<g class="cab" data-cab="${c},${r}"><rect x="${f1(X(c) + sw * 0.4)}" y="${f1(Y(r) + sw * 0.4)}" width="${f1(W - sw * 0.8)}" height="${f1(H - sw * 0.8)}" rx="${f1(base * 0.03)}" fill="${col}" fill-opacity="${opts.bare ? 0.32 : 0.26}" stroke="${sel ? "#ffd400" : grid}" stroke-width="${f1(sel ? sw * 1.6 : sw * 0.35)}"/>`);
      out.push(`<text x="${f1(X(c) + W - base * 0.06)}" y="${f1(Y(r) + H - base * 0.07)}" font-size="${f1(fs * 0.78)}" fill="${fg}" fill-opacity="0.75" text-anchor="end">C${c}-R${r}</text>`);
      const step = mode === "data" ? cell.dStep : cell.pStep;
      if (step) out.push(`<text x="${f1(X(c) + base * 0.06)}" y="${f1(Y(r) + fs * 1.05)}" font-size="${f1(fs * 0.8)}" fill="${fg}" fill-opacity="0.8">#${step}</text>`);
      out.push(`</g>`);
    }
    // chains
    const chains = chainsFor(res, mode);
    out.push(`<g pointer-events="none">`);
    chains.forEach((ch) => {
      const pts = ch.cells.map(([c, r]) => [cx(c), cy(r)]);
      if (pts.length > 1) {
        out.push(`<polyline points="${pts.map((p) => f1(p[0]) + "," + f1(p[1])).join(" ")}" fill="none" stroke="${theme === "dark" ? "#000" : "#fff"}" stroke-width="${f1(sw * 2.1)}" stroke-linejoin="round" stroke-linecap="round" opacity="0.55"/>`);
        out.push(`<polyline points="${pts.map((p) => f1(p[0]) + "," + f1(p[1])).join(" ")}" fill="none" stroke="${ch.color}" stroke-width="${f1(sw)}" stroke-linejoin="round" stroke-linecap="round"${ch.dash ? ` stroke-dasharray="${ch.dash.split(" ").map((v) => f1(v * sw)).join(" ")}"` : ""}/>`);
        for (let i = 0; i < pts.length - 1; i++) { // arrowheads at midpoints
          const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, a = Math.atan2(y2 - y1, x2 - x1), L = base * 0.11;
          const p1 = [mx + Math.cos(a) * L * 0.6, my + Math.sin(a) * L * 0.6];
          const p2 = [mx + Math.cos(a + 2.5) * L, my + Math.sin(a + 2.5) * L];
          const p3 = [mx + Math.cos(a - 2.5) * L, my + Math.sin(a - 2.5) * L];
          out.push(`<polygon points="${[p1, p2, p3].map((p) => f1(p[0]) + "," + f1(p[1])).join(" ")}" fill="${ch.color}" stroke="${theme === "dark" ? "#000" : "#fff"}" stroke-width="${f1(sw * 0.3)}"/>`);
        }
      }
      // START
      const [sc, sr] = ch.cells[0], [ec, er] = ch.cells[ch.cells.length - 1];
      const single = ch.cells.length === 1;
      out.push(`<circle cx="${f1(cx(sc))}" cy="${f1(cy(sr))}" r="${f1(base * 0.075)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.5)}"/>`);
      const pillW = fs * (ch.label.length * 0.62 + 1.2), pillH = fs * 1.45;
      const px = X(sc) + base * 0.05, py = Y(sr) + H - base * 0.07 - fs * 0.9 - pillH - base * 0.02;
      out.push(`<g class="start"><rect x="${f1(px)}" y="${f1(py)}" width="${f1(pillW)}" height="${f1(pillH)}" rx="${f1(pillH / 2)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.45)}"/><text x="${f1(px + pillW / 2)}" y="${f1(py + pillH * 0.72)}" font-size="${f1(fs)}" font-weight="700" fill="#fff" text-anchor="middle">${esc(ch.label)}</text></g>`);
      const sbW = fs * 4.6, sbH = fs * 1.35, sbx = X(sc) + W / 2 - sbW / 2, sby = Y(sr) + H * 0.12 + fs * 0.6;
      if (!single) out.push(`<g class="startbadge"><rect x="${f1(sbx)}" y="${f1(sby)}" width="${f1(sbW)}" height="${f1(sbH)}" rx="${f1(fs * 0.25)}" fill="#00c853" stroke="#000" stroke-width="${f1(sw * 0.3)}"/><text x="${f1(sbx + sbW / 2)}" y="${f1(sby + sbH * 0.74)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="#000" text-anchor="middle">▶ START</text></g>`);
      // END
      const ebW = single ? fs * 7.2 : fs * 4, ebx = X(ec) + W / 2 - ebW / 2, eby = Y(er) + H * 0.12 + fs * 0.6;
      out.push(`<g class="endbadge"><rect x="${f1(ebx)}" y="${f1(eby)}" width="${f1(ebW)}" height="${f1(sbH)}" rx="${f1(fs * 0.25)}" fill="${single ? "#ffab00" : "#ff1744"}" stroke="#000" stroke-width="${f1(sw * 0.3)}"/><text x="${f1(ebx + ebW / 2)}" y="${f1(eby + sbH * 0.74)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="${single ? "#000" : "#fff"}" text-anchor="middle">${single ? "▶ START/END ■" : "■ END"}</text></g>`);
      if (!single) out.push(`<rect x="${f1(cx(ec) - base * 0.06)}" y="${f1(cy(er) - base * 0.06)}" width="${f1(base * 0.12)}" height="${f1(base * 0.12)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.5)}"/>`);
    });
    out.push(`</g>`);
    if (!opts.bare) {
      for (let c = 1; c <= cols; c++) out.push(`<text x="${f1(cx(c))}" y="${f1(mT + rows * H + mB * 0.45)}" font-size="${f1(fs * 1.1)}" font-weight="700" fill="${fg}" text-anchor="middle">C${c}</text>`);
      for (let r = 1; r <= rows; r++) out.push(`<text x="${f1(mL * 0.5)}" y="${f1(cy(r) + fs * 0.4)}" font-size="${f1(fs * 1.1)}" font-weight="700" fill="${fg}" text-anchor="middle">R${r}</text>`);
      out.push(`<text x="${f1(mL)}" y="${f1(mT + rows * H + mB * 0.85)}" font-size="${f1(fs * 0.9)}" fill="${fg}" fill-opacity="0.8">FRONT VIEW — Looking at display face · ${mode === "data" ? "DATA" : "POWER"} wiring · start bottom-left, vertical</text>`);
    }
    out.push(`</svg>`);
    return out.join("");
  }

  const api = { buildSvg, PALETTE, DASH };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSRender = api;
})(typeof self !== "undefined" ? self : this);
