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

  /* Line-style legend model — shared by the on-screen chip, Legend tab, SVG, PNG and PDF. */
  const STYLE_NAME = { A: "Solid", B: "Dashed", C: "Dotted", D: "Dash-dot" };
  function lineLegend(res, mode) {
    if (mode === "data" && res.brand === "samsung") {
      const fiber = res.ctrl.trunk === "fiber";
      return { title: "LINE STYLE", dataMode: true, samsung: true,
        items: [{ key: "A", dash: "", name: "Solid", short: "Solid = OCM data chain (I/G → cabinets)", desc: "OCM cable from the I/G card DATA OUT (Forward) into the first cabinet, then cabinet DATA OUT → next DATA IN in arrow order." },
          { key: "R", dash: "2 2", name: "Dotted", short: "Dotted = OCM return to I/G (redundancy)", desc: "OCM cable from the last cabinet DATA OUT back to the I/G card DATA IN (Reverse) — Samsung redundancy connection. Always a short hop (OCM ≈ 1.5 m)." }].filter((it) => it.key !== "R" || res.data.chains.some((c) => c.ret))
          .concat(res.data.chains.some((c) => c.leaps) ? [{ key: "L", dash: "", zag: true, name: "Angled", short: "Angled = leapfrog hop (skips one cabinet)", desc: "Samsung leapfrog on 1-wide / 1-high sections: a simple angled line skips one cabinet so the last cabinet ends beside the I/G card (OCM cables are only ≈ 1.5 m)." }] : []),
        notes: [res.ctrl.noIG ? `Color = one S-Box Ethernet port block (≤${(res.ctrl.portMaxPx || 0).toLocaleString("en-US")} px each, no I/G card). ETHn badge = Cat7 STP Ethernet from the S-Box port into this cabinet. Block shapes are a planner estimate. Tap a badge for details.` : `Color = one I/G card block (one S-Box port). IGn badge = I/G card fed by a ${fiber ? "fiber ONE CONNECT" : "copper HDBT (Cat6 STP)"} trunk from the S-Box. Tap a badge for card details.`] };
    }
    if (mode === "data") {
      return { title: "LINE STYLE", dataMode: true,
        items: [{ key: "A", dash: "", name: "Solid", short: "Solid = data cable path", desc: "A data chain: CAT5 from a controller port (START) through each cabinet to END. Data lines are always solid." }],
        notes: ["Color = one controller port chain (e.g. C1-P3). Arrows point away from the controller."] };
    }
    const counts = {}; res.power.runs.forEach((r) => { counts[r.letter] = (counts[r.letter] || 0) + 1; });
    const letters = Object.keys(counts).sort();
    const desc = { A: "Run A = 1st power cord on a circuit.", B: "Run B = 2nd cord plugged into the SAME circuit (duplex/quad outlet).", C: "Run C = 3rd cord on the same circuit (quad outlet).", D: "Run D = 4th cord on the same circuit (quad outlet)." };
    const items = letters.map((l) => ({ key: l, dash: DASH[l] || "", name: STYLE_NAME[l], short: `${STYLE_NAME[l]} = Run ${l}${l === "A" ? " (1st cord on circuit)" : " (shares a circuit)"}`, desc: desc[l] + ` (${counts[l]} run${counts[l] > 1 ? "s" : ""})` }));
    const vA = res.power ? `${res.power.volts} V / ${res.power.breakerA || 20} A` : "120 V / 20 A";
    const notes = [`Power basis: ${vA} branch circuits. Color = one ${res.power ? res.power.breakerA || 20 : 20} A circuit (breaker). Same color = same breaker.`,
      letters.length > 1 ? "Dashed/dotted is NOT a different cable. It only tells runs on the same breaker apart. Wire every line the same way: START outlet > cabinets in arrow order > END."
        : "Every circuit has a single run here, so all lines are solid."];
    return { title: "LINE STYLE", dataMode: false, items, notes };
  }
  function legendSwatchSvg(dash, color, w, h, zag) {
    if (zag) {
      const y = h * 0.78, peak = h * 0.18;
      return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="1,${y} ${w / 2},${peak} ${w - 1},${y}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="miter" stroke-linecap="round"/></svg>`;
    }
    const da = dash ? ` stroke-dasharray="${dash.split(" ").map((v) => v * 3).join(" ")}"` : "";
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><line x1="1" y1="${h / 2}" x2="${w - 1}" y2="${h / 2}" stroke="${color}" stroke-width="3" stroke-linecap="round"${da}/></svg>`;
  }
  /* Samsung configurator leapfrog (Chas clips: 4-cab and 8-cab rows):
   * Adjacent hops stay on the cabinet centerline (pure straight). Only a skip (|dc| or |dr| === 2)
   * is a 2-segment V: start → apex over the skipped cabinet's center → end.
   * Outbound (away from the I/G: left along a row, up a column) peaks above / left.
   * Return (back toward the I/G) peaks below / right, so the two directions never stack.
   * Apex height aims for a clearly readable ~22° chevron, clamped to the seam when a neighbouring
   * row/column is occupied and allowed to rise into empty space on a standalone 1-wide strip. */
  function leapVertex(x1, y1, x2, y2, W, H, room) {
    const dx = x2 - x1, dy = y2 - y1, horiz = Math.abs(dx) >= Math.abs(dy);
    const want = Math.max((horiz ? H : W) * 0.42, (Math.hypot(dx, dy) / 2) * Math.tan((22 * Math.PI) / 180));
    const off = Math.min(want, room != null ? room : (horiz ? H : W) * 0.52);
    return [horiz ? (x1 + x2) / 2 : (x1 + x2) / 2 + (dy > 0 ? off : -off),
            horiz ? (y1 + y2) / 2 + (dx > 0 ? off : -off) : (y1 + y2) / 2];
  }
  function leapRoom(c1, r1, c2, r2, cols, rows, W, H) {
    const sc = (c1 + c2) / 2, sr = (r1 + r2) / 2;
    if (Math.abs(c2 - c1) >= Math.abs(r2 - r1)) { // horizontal: left → above, right → below
      if (c2 - c1 < 0) return (sr + 1 <= rows ? 0.52 : 0.95) * H; // top edge of wall: plenty of room
      return (sr - 1 >= 1 ? 0.52 : 0.62) * H; // bottom row: stay clear of the C1, C2… labels
    }
    const neighbour = (r2 > r1) ? sc - 1 >= 1 : sc + 1 <= cols; // up → left, down → right
    return (neighbour ? 0.52 : 0.95) * W;
  }

  /* opts: { bare:boolean, theme:"dark"|"light", selected:"c,r" } */
  function buildSvg(res, mode, opts) {
    opts = opts || {};
    const theme = opts.theme || "dark";
    const fg = theme === "dark" ? "#e8edf2" : "#111", bg = theme === "dark" ? "#0d1117" : "#ffffff";
    const grid = theme === "dark" ? "#3a4450" : "#9aa4ae";
    const { cols, rows } = res.cfg; const W = res.cab.wMm, H = res.cab.hMm;
    /* mixed sizes: res.layout = { colW[c], rowH[r] } (mm). Absent → uniform grid, identical output to the stock renderer. */
    const LAY = res.layout || null;
    const CW = (c) => (LAY ? LAY.colW[c] : W), RH = (r) => (LAY ? LAY.rowH[r] : H);
    const colX = [], rowY = [];
    if (LAY) { let a = 0; for (let c = 1; c <= cols; c++) { colX[c] = a; a += LAY.colW[c]; } a = 0; for (let r = rows; r >= 1; r--) { rowY[r] = a; a += LAY.rowH[r]; } }
    const wallW = LAY ? colX[cols] + LAY.colW[cols] : cols * W, wallH = LAY ? rowY[1] + LAY.rowH[1] : rows * H;
    const base = Math.min(W, H);
    const fs = base * 0.105, sw = base * 0.028;
    const FS0 = fs, SC = (c, r) => (LAY ? Math.min(1, Math.max(0.55, Math.min(CW(c), RH(r)) / base)) : 1);
    const LL = opts.bare ? null : lineLegend(res, mode);
    const SAM = res.brand === "samsung" && mode === "data";
    const llLines = LL ? LL.items.length + 1 : 0;
    const multiSb = SAM && res.data.controllers && res.data.controllers.length > 1;
    const mL = opts.bare ? 0 : base * 0.55, mB = opts.bare ? 0 : base * (0.62 + 0.2 * llLines), mT = opts.bare ? 0 : base * (multiSb ? 0.42 : 0.25), mR = opts.bare ? 0 : base * (LAY ? 0.9 : 0.25); // mixed walls: extra room on mixed walls so narrow edge columns clear the zoom buttons
    const totW = Math.max(mL + wallW + mR, opts.bare ? 0 : mL + fs * 26), totH = mT + wallH + mB;
    const X = (c) => (LAY ? mL + colX[c] : mL + (c - 1) * W), Y = (r) => (LAY ? mT + rowY[r] : mT + (rows - r) * H); // top-left of cabinet
    const cx = (c) => X(c) + CW(c) / 2, cy = (r) => Y(r) + RH(r) / 2;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(totW)} ${f1(totH)}" width="${f1(totW)}" height="${f1(totH)}" font-family="Helvetica, Arial, sans-serif" data-w="${f1(totW)}" data-h="${f1(totH)}">`);
    out.push(`<rect x="0" y="0" width="${f1(totW)}" height="${f1(totH)}" fill="${opts.bare ? "none" : bg}"/>`);
    // cabinets
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) {
      const W = CW(c), H = RH(r), fs = FS0 * SC(c, r);
      const cell = res.cells[c + "," + r]; const split = SAM && cell.dChain2 != null; // Samsung IW009B: cabinet shared by two ports (left half / right half)
      const col = split ? "#777" : colorFor(res, mode, cell);
      const sel = opts.selected === c + "," + r;
      out.push(`<g class="cab" data-cab="${c},${r}"><rect x="${f1(X(c) + sw * 0.4)}" y="${f1(Y(r) + sw * 0.4)}" width="${f1(W - sw * 0.8)}" height="${f1(H - sw * 0.8)}" rx="${f1(base * 0.03)}" fill="${col}" fill-opacity="${opts.bare ? 0.32 : 0.26}" stroke="${sel ? "#ffd400" : grid}" stroke-width="${f1(sel ? sw * 1.6 : sw * 0.35)}"/>`);
      if (split) { const hx = X(c) + sw * 0.4, hy = Y(r) + sw * 0.4, hw2 = (W - sw * 0.8) / 2, hh2 = H - sw * 0.8;
        out.push(`<rect x="${f1(hx)}" y="${f1(hy)}" width="${f1(hw2)}" height="${f1(hh2)}" fill="${PALETTE[cell.dChain % PALETTE.length]}" fill-opacity="${opts.bare ? 0.45 : 0.38}"/><rect x="${f1(hx + hw2)}" y="${f1(hy)}" width="${f1(hw2)}" height="${f1(hh2)}" fill="${PALETTE[cell.dChain2 % PALETTE.length]}" fill-opacity="${opts.bare ? 0.45 : 0.38}"/>`); }
      if (SAM) { // Samsung data only: grey port hub at the wiring point (under the OCM line; leapfrogs go around it)
        const hw = Math.min(W * 0.34, H * 0.62), hh = Math.min(H * 0.24, W * 0.62);
        const hubFill = theme === "dark" ? "#8c939c" : "#c5c9ce", hubStroke = theme === "dark" ? "#d0d4d8" : "#5c636a";
        out.push(`<rect class="port" x="${f1(cx(c) - hw / 2)}" y="${f1(cy(r) - hh / 2)}" width="${f1(hw)}" height="${f1(hh)}" rx="${f1(Math.min(hw, hh) * 0.14)}" fill="${hubFill}" stroke="${hubStroke}" stroke-width="${f1(sw * 0.4)}"/>`);
      }
      out.push(`<text x="${f1(X(c) + W - base * 0.06)}" y="${f1(Y(r) + H - base * 0.07)}" font-size="${f1(fs * 0.78)}" fill="${fg}" fill-opacity="0.75" text-anchor="end">C${c}-R${r}</text>`);
      const step = mode === "data" ? cell.dStep : cell.pStep;
      if (step) out.push(`<text x="${f1(X(c) + base * 0.06)}" y="${f1(Y(r) + fs * 1.05)}" font-size="${f1(fs * 0.8)}" fill="${fg}" fill-opacity="0.8">#${step}</text>`);
      out.push(`</g>`);
    }
    if (SAM && res.data.controllers && res.data.controllers.length > 1) { // one outline + label per S-Box canvas
      const frame = theme === "dark" ? "#e8edf2" : "#1a1f24";
      res.data.controllers.forEach((k) => {
        if (k.c0 == null) return;
        const pad = sw * 0.6, x = X(k.c0) + pad, y = Y(k.r1) + pad, rw = (LAY ? X(k.c1) + CW(k.c1) - X(k.c0) : (k.c1 - k.c0 + 1) * W) - pad * 2, rh = (LAY ? Y(k.r0) + RH(k.r0) - Y(k.r1) : (k.r1 - k.r0 + 1) * H) - pad * 2;
        out.push(`<rect class="sboxframe" data-sbox="${k.index}" x="${f1(x)}" y="${f1(y)}" width="${f1(rw)}" height="${f1(rh)}" fill="none" stroke="${frame}" stroke-width="${f1(sw * 0.7)}" stroke-dasharray="${f1(sw * 1.6)} ${f1(sw * 0.9)}" opacity="0.85"/>`);
        const lw = fs * 5.2, lh = fs * 1.35, lx = x + sw, ly = Math.max(1, y - lh - sw);
        out.push(`<g class="sboxlabel"><rect x="${f1(lx)}" y="${f1(ly)}" width="${f1(lw)}" height="${f1(lh)}" rx="${f1(fs * 0.2)}" fill="${frame}" fill-opacity="0.88"/><text x="${f1(lx + lw / 2)}" y="${f1(ly + lh * 0.74)}" font-size="${f1(fs * 0.85)}" font-weight="800" fill="${theme === "dark" ? "#111" : "#fff"}" text-anchor="middle">S-BOX ${k.index}</text></g>`);
      });
    }
    // chains
    const chains = chainsFor(res, mode);
    out.push(`<g pointer-events="none">`);
    chains.forEach((ch) => {
      const ofs = SAM && res.data.chains[ch.id].offs; // shared cabinets: each port's line runs down its own half
      const pts = ch.cells.map(([c, r], i) => [cx(c) + (ofs ? ofs[i] * W * 0.2 : 0), cy(r)]);
      const hops = SAM && res.data.chains[ch.id].hops;
      if (hops && hops.some((h) => h.kind !== "adjacent") && pts.length > 1) { // Samsung: straight hops + angled leapfrog chevrons (configurator style)
        const under = theme === "dark" ? "#000" : "#fff"; const segs = [];
        hops.forEach((h, i) => {
          const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
          if (h.kind === "leap") {
            const room = leapRoom(h.from[0], h.from[1], h.to[0], h.to[1], cols, rows, W, H);
            const [qx, qy] = leapVertex(x1, y1, x2, y2, W, H, room);
            segs.push({ d: `M${f1(x1)},${f1(y1)} L${f1(qx)},${f1(qy)} L${f1(x2)},${f1(y2)}`, leap: true, m: [(qx + x2) / 2, (qy + y2) / 2], a: Math.atan2(y2 - qy, x2 - qx) });
          } else segs.push({ d: `M${f1(x1)},${f1(y1)} L${f1(x2)},${f1(y2)}`, leap: false, m: [(x1 + x2) / 2, (y1 + y2) / 2], a: Math.atan2(y2 - y1, x2 - x1) });
        });
        segs.forEach((g) => out.push(`<path d="${g.d}" fill="none" stroke="${under}" stroke-width="${f1(sw * 2.1)}" stroke-linecap="round" stroke-linejoin="miter" opacity="0.55"/>`));
        segs.forEach((g) => out.push(`<path class="${g.leap ? "leap" : "hop"}" d="${g.d}" fill="none" stroke="${ch.color}" stroke-width="${f1(sw)}" stroke-linecap="round" stroke-linejoin="miter"/>`));
        segs.forEach((g) => {
          const [mx, my] = g.m, a = g.a, L = base * 0.11;
          const P = [[mx + Math.cos(a) * L * 0.6, my + Math.sin(a) * L * 0.6], [mx + Math.cos(a + 2.5) * L, my + Math.sin(a + 2.5) * L], [mx + Math.cos(a - 2.5) * L, my + Math.sin(a - 2.5) * L]];
          out.push(`<polygon points="${P.map((p) => f1(p[0]) + "," + f1(p[1])).join(" ")}" fill="${ch.color}" stroke="${under}" stroke-width="${f1(sw * 0.3)}"/>`);
        });
      } else if (pts.length > 1) {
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
      const fs = FS0 * Math.min(SC(sc, sr), SC(ec, er));
      const single = ch.cells.length === 1;
      out.push(`<circle cx="${f1(cx(sc))}" cy="${f1(cy(sr))}" r="${f1(base * 0.075)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.5)}"/>`);
      const pillW = fs * (ch.label.length * 0.62 + 1.2), pillH = fs * 1.45;
      const px = X(sc) + base * 0.05, py = Y(sr) + RH(sr) - base * 0.07 - fs * 0.9 - pillH - base * 0.02;
      out.push(`<g class="start"><rect x="${f1(px)}" y="${f1(py)}" width="${f1(pillW)}" height="${f1(pillH)}" rx="${f1(pillH / 2)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.45)}"/><text x="${f1(px + pillW / 2)}" y="${f1(py + pillH * 0.72)}" font-size="${f1(fs)}" font-weight="700" fill="#fff" text-anchor="middle">${esc(ch.label)}</text></g>`);
      if (SAM && res.data.chains[ch.id].ret) { // OCM redundancy return: last cabinet → I/G (short hop: adjacent, diagonal or one leap)
        const ig = res.data.chains[ch.id].igCell; const ex = cx(ec), ey = cy(er), gx = cx(ig[0]) + W * 0.2, gy = cy(ig[1]) + H * 0.2;
        const rh = res.data.chains[ch.id].retHop || {};
        const leapRet = rh.kind === "leap";
        const d = leapRet ? (([qx, qy]) => `M${f1(ex)},${f1(ey)} L${f1(qx)},${f1(qy)} L${f1(gx)},${f1(gy)}`)(leapVertex(ex, ey, gx, gy, W, H, leapRoom(rh.from[0], rh.from[1], rh.to[0], rh.to[1], cols, rows, W, H))) : `M${f1(ex)},${f1(ey)} L${f1(gx)},${f1(gy)}`;
        out.push(`<path class="ocmret" d="${d}" fill="none" stroke="${ch.color}" stroke-width="${f1(sw * 0.7)}" stroke-dasharray="${f1(sw * 0.9)} ${f1(sw * 0.9)}" stroke-linecap="round" stroke-linejoin="miter"/>`);
      }
      const sbW = fs * 4.6, sbH = fs * 1.35, sbx = X(sc) + CW(sc) / 2 - sbW / 2, sby = Y(sr) + RH(sr) * 0.12 + fs * 0.6;
      if (!single) out.push(`<g class="startbadge"><rect x="${f1(sbx)}" y="${f1(sby)}" width="${f1(sbW)}" height="${f1(sbH)}" rx="${f1(fs * 0.25)}" fill="#00c853" stroke="#000" stroke-width="${f1(sw * 0.3)}"/><text x="${f1(sbx + sbW / 2)}" y="${f1(sby + sbH * 0.74)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="#000" text-anchor="middle">${SAM ? "▶ OCM IN" : "▶ START"}</text></g>`);
      // END
      const ebW = single ? fs * 7.2 : (SAM ? fs * 5.6 : fs * 4), ebx = X(ec) + CW(ec) / 2 - ebW / 2, eby = Y(er) + RH(er) * 0.12 + fs * 0.6;
      out.push(`<g class="endbadge"><rect x="${f1(ebx)}" y="${f1(eby)}" width="${f1(ebW)}" height="${f1(sbH)}" rx="${f1(fs * 0.25)}" fill="${single ? "#ffab00" : "#ff1744"}" stroke="#000" stroke-width="${f1(sw * 0.3)}"/><text x="${f1(ebx + ebW / 2)}" y="${f1(eby + sbH * 0.74)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="${single ? "#000" : "#fff"}" text-anchor="middle">${single ? (SAM ? "I/G ▶ ■" : "▶ START/END ■") : (SAM && res.data.chains[ch.id].ret ? "■ END → IG" : "■ END")}</text></g>`);
      if (!single) out.push(`<rect x="${f1(cx(ec) - base * 0.06)}" y="${f1(cy(er) - base * 0.06)}" width="${f1(base * 0.12)}" height="${f1(base * 0.12)}" fill="${ch.color}" stroke="${fg}" stroke-width="${f1(sw * 0.5)}"/>`);
    });
    out.push(`</g>`);
    if (mode === "power" && res.power.unverifiedRuns) { // mixed sizes: runs whose power-chain limit is not published
      res.power.runs.filter((ru) => ru.unverified).forEach((ru) => {
        ru.cells.forEach(([c, r]) => out.push(`<rect class="unverified" x="${f1(X(c) + sw)}" y="${f1(Y(r) + sw)}" width="${f1(CW(c) - sw * 2)}" height="${f1(RH(r) - sw * 2)}" fill="none" stroke="#ff1744" stroke-width="${f1(sw * 0.9)}" stroke-dasharray="${f1(sw * 2)} ${f1(sw * 1.2)}"/>`));
        const [tc, tr] = ru.cells[ru.cells.length - 1], tf = FS0 * SC(tc, tr);
        out.push(`<text x="${f1(cx(tc))}" y="${f1(Y(tr) + RH(tr) * 0.42)}" font-size="${f1(tf * 0.9)}" font-weight="900" fill="#ff1744" stroke="#000" stroke-width="${f1(sw * 0.25)}" text-anchor="middle">⚠ LIMIT?</text>`);
      });
    }
    if (SAM) { // I/G card badges at each block entry (tappable)
      const fiber = res.ctrl.trunk === "fiber"; const tcol = fiber ? "#00bcd4" : "#d9822b";
      res.data.chains.forEach((ch) => {
        const [gc, gr] = ch.igCell; const fs = FS0 * SC(gc, gr); const bw = fs * 5.4, bh = fs * 2.5, bx = X(gc) + CW(gc) - bw - base * 0.04, by = Y(gr) + RH(gr) - bh - base * 0.2;
        out.push(`<g class="igbadge" data-ig="${ch.id}" style="cursor:pointer"><rect x="${f1(bx)}" y="${f1(by)}" width="${f1(bw)}" height="${f1(bh)}" rx="${f1(fs * 0.3)}" fill="#ffb000" stroke="#000" stroke-width="${f1(sw * 0.5)}"/>` +
          `<rect x="${f1(bx)}" y="${f1(by + bh - fs * 0.35)}" width="${f1(bw)}" height="${f1(fs * 0.35)}" fill="${tcol}"/>` +
          `<text x="${f1(bx + bw / 2)}" y="${f1(by + fs * 1.0)}" font-size="${f1(fs * 0.95)}" font-weight="800" fill="#000" text-anchor="middle">▣ ${esc(ch.igLabel)}</text>` +
          `<text x="${f1(bx + bw / 2)}" y="${f1(by + fs * 1.9)}" font-size="${f1(fs * 0.62)}" font-weight="700" fill="#000" text-anchor="middle">${esc(ch.label)} ${fiber ? "FIBER" : "HDBT"}</text></g>`);
      });
    }
    if (!opts.bare) {
      for (let c = 1; c <= cols; c++) out.push(`<text x="${f1(cx(c))}" y="${f1(mT + wallH + base * 0.3)}" font-size="${f1(fs * 1.1)}" font-weight="700" fill="${fg}" text-anchor="middle">C${c}</text>`);
      for (let r = 1; r <= rows; r++) out.push(`<text x="${f1(mL * 0.5)}" y="${f1(cy(r) + fs * 0.4)}" font-size="${f1(fs * 1.1)}" font-weight="700" fill="${fg}" text-anchor="middle">R${r}</text>`);
      const y0 = mT + wallH + base * 0.58;
      out.push(`<text x="${f1(mL)}" y="${f1(y0)}" font-size="${f1(fs * 0.9)}" fill="${fg}" fill-opacity="0.8">FRONT VIEW — Looking at display face · ${mode === "data" ? "DATA" : `POWER ${res.power.volts} V / ${res.power.breakerA} A`} wiring · ${res.brand === "samsung" ? (mode === "data" ? "S-Box → trunk → I/G (block entry) → OCM chain" + (res.data.chains.some((c) => c.ret) ? " → return to I/G" : "") : "Samsung daisy chains · feed at lowest cabinet") : "start bottom-left, vertical"}</text>`);
      LL.items.forEach((it, i) => {
        const yy = y0 + fs * 1.45 * (i + 1), ex = mL + fs * 3.2;
        const dsh = it.dash ? ` stroke-dasharray="${it.dash.split(" ").map((v) => f1(v * sw)).join(" ")}"` : "";
        const midy = yy - fs * 0.3;
        const swatch = it.zag
          ? `<polyline points="${f1(mL)},${f1(midy)} ${f1((mL + ex) / 2)},${f1(midy - fs * 0.7)} ${f1(ex)},${f1(midy)}" fill="none" stroke="${fg}" stroke-width="${f1(sw)}" stroke-linejoin="miter" stroke-linecap="round"/>`
          : `<line x1="${f1(mL)}" y1="${f1(midy)}" x2="${f1(ex)}" y2="${f1(midy)}" stroke="${fg}" stroke-width="${f1(sw)}" stroke-linecap="round"${dsh}/>`;
        out.push(`${swatch}<text x="${f1(ex + fs * 0.5)}" y="${f1(yy)}" font-size="${f1(fs * 0.85)}" fill="${fg}">${esc(it.short)}</text>`);
      });
      out.push(`<text x="${f1(mL)}" y="${f1(y0 + fs * 1.45 * (LL.items.length + 1))}" font-size="${f1(fs * 0.75)}" fill="${fg}" fill-opacity="0.75">${esc(LL.samsung ? "Color = I/G card block (S-Box port). IGn = I/G card." + (res.data.controllers.length > 1 ? " Dashed frame = one S-Box canvas (remainders get their own S-Box)." : "") : LL.dataMode ? "Color = controller-port chain." : `Color = ${res.power.breakerA} A circuit @ ${res.power.volts} V. Dash style only separates runs sharing a breaker — not a different cable.`)}</text>`);
    }
    out.push(`</svg>`);
    return out.join("");
  }

  const api = { buildSvg, PALETTE, DASH, lineLegend, legendSwatchSvg };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSRender = api;
})(typeof self !== "undefined" ? self : this);
