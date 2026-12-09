/* connectION — Samsung cabling engine (fully isolated from the Absen/NovaStar engine in calc.js).
 * Signal chain: S-Box port → copper HDBT (Cat6 STP) or fiber ONE CONNECT trunk → I/G card at the block's
 * entry cabinet → OCM Forward through the cabinets → OCM return from the last cabinet to I/G Reverse.
 * One I/G = one S-Box port = one rectangular block ≤ 1920×1080 px (1920×2160 for The Wall).
 * Power: Samsung max W per cabinet (no power-factor adder), Samsung chain limits per daisy chain,
 * 20 A circuits at NEC 80% (or 100%); configurator min-circuit formula reported alongside.
 * Coordinates match calc.js: c = 1..cols (left→right, FRONT VIEW), r = 1..rows (bottom→top). */
(function (root) {
  "use strict";
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  /* Legacy named bases (kept so older tests / saved links still resolve; the UI now sends { volts, breakerAmps }). */
  const BASES = {
    nec120: { volts: 120 },
    cfg110: { volts: 110 },
    cfg208: { volts: 208 }
  };
  /* Electrical basis for a { volts, breakerAmps } request: 120 V uses chain110, 208/220 V uses chain220.
   * NEC 80% = round(volts × breakerAmps × 0.8); 100% = volts × breakerAmps. Isolated from calc.js on purpose. */
  function electricalFor(cat, cfg) {
    const E = samsungMeta(cat).electrical || { breakerA: 20, necFactor: 0.8, maxRunsPerCircuit: 4 };
    const legacy = cfg && BASES[cfg.samBasis] ? BASES[cfg.samBasis].volts : null;
    const v = Number(cfg && cfg.volts != null ? cfg.volts : legacy), a = Number(cfg && cfg.breakerAmps);
    const volts = (v >= 100 && v <= 300) ? v : 120;
    const breakerA = (a > 0 && a <= 100) ? a : (E.breakerA || 20);
    const necFactor = E.necFactor || 0.8;
    const high = volts >= 200;
    return { volts, breakerA, necFactor, high, chainKey: high ? "chain220" : "chain110", maxRuns: E.maxRunsPerCircuit || 4,
      circuitW: Math.round(volts * breakerA * necFactor), circuitWMax: volts * breakerA,
      label: `${volts} V / ${breakerA} A` };
  }

  function samsungMeta(cat) { return (cat.manufacturers && cat.manufacturers.samsung) || {}; }
  function igTypeOf(cat, sbox) { const t = samsungMeta(cat).igTypes || {}; return t[sbox.igType] || { name: sbox.ig || "I/G card", sku: sbox.igCardSku || "—", igNotes: sbox.igNotes || "", dipSwitches: null, trunk: sbox.trunk }; }
  function isWall(cab) { return (cab.igBlockPx || [1920, 1080])[1] > 1080; }
  function isStrip(cab) { return cab.pxW < cab.pxH; } // -F narrow cabinets

  function derived(cab) {
    const area = (cab.wMm / 1000) * (cab.hMm / 1000);
    const maxW = cab.wMax, avgW = cab.wTyp != null ? cab.wTyp : null;
    return { area, maxW, avgW, btuMax: maxW * 3.412, btuAvg: avgW != null ? avgW * 3.412 : null, px: cab.pxW * cab.pxH,
      chain110: cab.chain110, chain220: cab.chain220, chainSrc: cab.chainSrc || "manual",
      blockPxW: (cab.igBlockPx || [1920, 1080])[0], blockPxH: (cab.igBlockPx || [1920, 1080])[1] };
  }

  /* S-Box canvas size (4K 3840×2160 or 8K 7680×4320). Prefer catalog maxW/maxH; fall back from maxPx. */
  function sboxCanvas(sbox) {
    const eightK = (sbox.maxPx || 0) > 8294400;
    return { maxW: sbox.maxW || (eightK ? 7680 : 3840), maxH: sbox.maxH || (eightK ? 4320 : 2160) };
  }
  /* How many FHD/port blocks (and cabinets) fit in one S-Box canvas, as a rectangle of at most sbox.ports ports. */
  function sboxTileSize(cab, sbox) {
    const d = derived(cab), { maxW, maxH } = sboxCanvas(sbox);
    if (sbox.portMaxPx) { // pixel-capped Ethernet ports (SBB-CJ4J / MEJ): canvas = whole cabinets inside maxW×maxH, ports partitioned by pixel budget
      const capCells = Math.max(1, Math.floor(sbox.portMaxPx / (cab.pxW * cab.pxH)));
      const sbCols = Math.max(1, Math.floor(maxW / cab.pxW)), sbRows = Math.max(1, Math.floor(maxH / cab.pxH));
      const nom = portBlocks(cab, sbCols, sbRows, capCells, sbox.ports).blocks[0];
      return { bw: nom ? nom.w : 1, bh: nom ? nom.h : 1, pbW: 1, pbH: 1, sbCols, sbRows, maxW, maxH, capCells, portMaxPx: sbox.portMaxPx };
    }
    if (cab.fracPorts) { // port blocks are not whole cabinets (IW009B: 1920×2160 = 1.5 × 3 cabinets): the canvas is whole cabinets, bands are cut by pixel
      let sbCols = Math.max(1, Math.floor(maxW / cab.pxW)), sbRows = Math.max(1, Math.floor(maxH / cab.pxH));
      const bandsW = (n) => Math.ceil(n * cab.pxW / d.blockPxW), bandsH = (n) => Math.ceil(n * cab.pxH / d.blockPxH);
      while (bandsW(sbCols) * bandsH(sbRows) > sbox.ports && (sbCols > 1 || sbRows > 1)) { if (sbCols >= sbRows) sbCols--; else sbRows--; }
      return { bw: d.blockPxW / cab.pxW, bh: d.blockPxH / cab.pxH, pbW: bandsW(sbCols), pbH: bandsH(sbRows), sbCols, sbRows, maxW, maxH, frac: true };
    }
    const bw = Math.max(1, Math.floor(d.blockPxW / cab.pxW)), bh = Math.max(1, Math.floor(d.blockPxH / cab.pxH));
    let pbW = Math.max(1, Math.floor(maxW / d.blockPxW)), pbH = Math.max(1, Math.floor(maxH / d.blockPxH));
    if (pbW * pbH > sbox.ports) {
      let best = [1, 1], score = -1;
      for (let w = 1; w <= pbW; w++) for (let h = 1; h <= pbH; h++) {
        if (w * h > sbox.ports) continue;
        const s = w * h * 1000 - Math.abs(w / h - pbW / pbH);
        if (s > score) { score = s; best = [w, h]; }
      }
      pbW = best[0]; pbH = best[1];
    }
    return { bw, bh, pbW, pbH, sbCols: pbW * bw, sbRows: pbH * bh, maxW, maxH };
  }
  /* Pixel-capped port partition (SBB-CJ4J): split a w×h cabinet rectangle into the fewest rectangular blocks of at most
   * capCells cabinets each. Uniform grid first (fewest ports, then squarest); if that needs more than maxPorts ports,
   * one guillotine cut into two uniform bands. Blocks are returned top-left first, relative to (1,1) = bottom-left. */
  function uniformPlan(w, h, cap) {
    let best = null;
    for (let bw = 1; bw <= Math.min(w, cap); bw++) for (let bh = 1; bh <= Math.min(h, Math.floor(cap / bw)); bh++) {
      const n = Math.ceil(w / bw) * Math.ceil(h / bh), sq = Math.abs(bw - bh);
      if (!best || n < best.n || (n === best.n && (sq < best.sq || (sq === best.sq && bw * bh > best.bw * best.bh)))) best = { bw, bh, n, sq };
    }
    return best;
  }
  function partitionRect(w, h, cap, maxPorts) {
    const rects = (c0, c1, r0, r1, bw, bh) => tileBlocksInRect(c0, c1, r0, r1, bw, bh);
    const u = uniformPlan(w, h, cap);
    if (u.n <= maxPorts) return { blocks: rects(1, w, 1, h, u.bw, u.bh), uniform: true, ports: u.n };
    let best = null;
    for (let k = 1; k < w; k++) { const a = uniformPlan(k, h, cap), b = uniformPlan(w - k, h, cap), n = a.n + b.n; // vertical cut after k columns
      if (!best || n < best.n) best = { n, parts: [[1, k, 1, h, a.bw, a.bh], [k + 1, w, 1, h, b.bw, b.bh]] }; }
    for (let k = 1; k < h; k++) { const a = uniformPlan(w, k, cap), b = uniformPlan(w, h - k, cap), n = a.n + b.n; // horizontal cut after k rows
      if (!best || n < best.n) best = { n, parts: [[1, w, 1, k, a.bw, a.bh], [1, w, k + 1, h, b.bw, b.bh]] }; }
    if (best && best.n <= maxPorts) {
      const blocks = [].concat(...best.parts.map((q) => rects(...q))).sort((a, b) => (b.r1 - a.r1) || (a.c0 - b.c0));
      return { blocks, uniform: false, ports: blocks.length };
    }
    return { blocks: rects(1, w, 1, h, u.bw, u.bh), uniform: true, ports: u.n, over: true };
  }
  /* Samsung configurator allocation for pixel-capped Ethernet ports (SBB-CJ4J / MEJ), reverse-engineered from the
   * ME012J 8×8 and ME015J 10×10 configurator data-flow diagrams (cap = floor(659,722 px / cabinet px) cabinets per port):
   *  - wider than one port can carry (w > cap): the left `cap` columns become one cap×1 row strip per row
   *  - then, for the remaining narrow band taller than cap: vertical 1×cap strips from the top, repeated
   *  - the left-over corner (≤ cap each way) takes the largest rectangle (≤ cap cabinets, wider first) at its top-left,
   *    then the right strip (full height) and the strip under it.
   * ME012J 8×8 → 14 ports (8 row strips of 5, 3 vertical strips of 5, 2×2 + 1×3 + 2×1); ME015J 10×10 → 15 ports
   * (10 strips of 7, 3 vertical strips of 7, 3×2 + 3×1). Other sizes extend the same rules (planner estimate). */
  function stripPartition(w0, h0, cap) {
    const out = [], blk = (c0, c1, r0, r1) => out.push({ c0, c1, r0, r1, w: c1 - c0 + 1, h: r1 - r0 + 1, n: (c1 - c0 + 1) * (r1 - r0 + 1) });
    const rec = (c0, c1, r0, r1) => {
      const w = c1 - c0 + 1, h = r1 - r0 + 1;
      if (w <= 0 || h <= 0) return;
      if (w * h <= cap) { blk(c0, c1, r0, r1); return; }
      if (w > cap) { for (let r = r1; r >= r0; r--) blk(c0, c0 + cap - 1, r, r); rec(c0 + cap, c1, r0, r1); return; }
      if (h > cap) { let top = r1; while (top - r0 + 1 >= cap) { for (let c = c0; c <= c1; c++) blk(c, c, top - cap + 1, top); top -= cap; } rec(c0, c1, r0, top); return; }
      let a = 1, b = 1;
      for (let x = 1; x <= w; x++) for (let y = 1; y <= h; y++) if (x * y <= cap && (x * y > a * b || (x * y === a * b && x > a))) { a = x; b = y; }
      blk(c0, c0 + a - 1, r1 - b + 1, r1);
      rec(c0 + a, c1, r0, r1); rec(c0, c0 + a - 1, r0, r1 - b);
    };
    rec(1, w0, 1, h0);
    return out;
  }
  /* Port blocks of a pixel-capped canvas: configurator strip rules when they fit the S-Box, else the generic minimal split. */
  function portBlocks(cab, w, h, cap, maxPorts) {
    const st = stripPartition(w, h, cap);
    if (st.length <= maxPorts || cab.stripRules === false) return { blocks: st, uniform: false, ports: st.length };
    return partitionRect(w, h, cap, maxPorts);
  }
  /* Tile a rectangle into I/G (port) blocks from the TOP-LEFT (configurator convention). */
  function tileBlocksInRect(c0, c1, r0, r1, bw, bh) {
    const blocks = [];
    for (let top = r1; top >= r0; top -= bh) {
      const br0 = Math.max(r0, top - bh + 1), br1 = top;
      for (let bc0 = c0; bc0 <= c1; bc0 += bw) blocks.push({ c0: bc0, c1: Math.min(c1, bc0 + bw - 1), r0: br0, r1: br1 });
    }
    blocks.forEach((b) => { b.w = b.c1 - b.c0 + 1; b.h = b.r1 - b.r0 + 1; b.n = b.w * b.h; });
    return blocks;
  }
  /* Snap the wall into S-Box canvases from the top-left. Remainders (right, bottom, corner) each get a new S-Box. */
  function tileSboxCanvases(cols, rows, cab, sbox) {
    const S = sboxTileSize(cab, sbox);
    const canvases = [];
    for (let top = rows; top >= 1; top -= S.sbRows) {
      const r0 = Math.max(1, top - S.sbRows + 1), r1 = top;
      for (let c0 = 1; c0 <= cols; c0 += S.sbCols) canvases.push({ c0, c1: Math.min(cols, c0 + S.sbCols - 1), r0, r1 });
    }
    canvases.forEach((cv, i) => { cv.w = cv.c1 - cv.c0 + 1; cv.h = cv.r1 - cv.r0 + 1; cv.unit = i + 1; });
    return Object.assign({ canvases }, S);
  }
  /* Whole-wall I/G block list (no S-Box grouping). Kept for tests and tooling. */
  function tileBlocks(cols, rows, cab) {
    const d = derived(cab);
    const bw = Math.max(1, Math.floor(d.blockPxW / cab.pxW)), bh = Math.max(1, Math.floor(d.blockPxH / cab.pxH));
    const blocks = tileBlocksInRect(1, cols, 1, rows, bw, bh);
    return { blocks, maxCols: bw, maxRows: bh };
  }

  /* Path inside one I/G block — Samsung Display Configurator data-flow rules (see LEAPFROG-RULES.md).
   * OCM cables are ~1.5 m, so every hop (and the return to the I/G) stays short:
   *  - 1×N / N×1 strips: LEAPFROG. Number cabinets 1..n from the I/G (bottom of a column strip, right end of a row strip).
   *      odd n : 1,3,5,…,n, then n-1,…,4,2   (ends next to the I/G)          e.g. 5 → 1,3,5,4,2 ; 3 → 1,3,2
   *      even n: 1,2,4,…,n, then n-1,…,5,3   (ends one cabinet from the I/G)  e.g. 4 → 1,2,4,3 ; 2 → 1,2
   *  - W×H (W,H ≥ 2): I/G bottom-right → bottom row right→left → up column 1 → the rest (cols 2..W, rows 2..H)
   *      as a column serpentine starting downward. If that leaves an even number of columns, the last two
   *      columns are run as a row serpentine from the top down instead, so the chain always ends on row 2
   *      beside (above or diagonal to) the I/G.  */
  function leapOrder(n) {
    if (n <= 2) return Array.from({ length: n }, (_, i) => i + 1);
    const o = [];
    if (n % 2) { for (let p = 1; p <= n; p += 2) o.push(p); for (let p = n - 1; p >= 2; p -= 2) o.push(p); }
    else { o.push(1); for (let p = 2; p <= n; p += 2) o.push(p); for (let p = n - 1; p >= 3; p -= 2) o.push(p); }
    return o;
  }
  function blockPath(b) {
    const W = b.c1 - b.c0 + 1, H = b.r1 - b.r0 + 1, out = [];
    if (H === 1) return leapOrder(W).map((p) => [b.c1 - p + 1, b.r0]);
    if (W === 1) return leapOrder(H).map((p) => [b.c0, b.r0 + p - 1]);
    for (let c = b.c1; c >= b.c0; c--) out.push([c, b.r0]);
    for (let r = b.r0 + 1; r <= b.r1; r++) out.push([b.c0, r]);
    const k = W - 1, serp = k % 2 ? k : k - 2; // columns run as a column serpentine
    for (let i = 0; i < serp; i++) {
      const c = b.c0 + 1 + i;
      if (i % 2 === 0) for (let r = b.r1; r >= b.r0 + 1; r--) out.push([c, r]);
      else for (let r = b.r0 + 1; r <= b.r1; r++) out.push([c, r]);
    }
    if (!(k % 2)) for (let r = b.r1, j = 0; r >= b.r0 + 1; r--, j++) { // last two columns: row serpentine downward
      if (j % 2 === 0) out.push([b.c1 - 1, r], [b.c1, r]); else out.push([b.c1, r], [b.c1 - 1, r]);
    }
    return out;
  }
  /* Per-family path styles seen in the Samsung configurator (cab.pathStyle):
   *  "uLeft"   IWA-R (IW008A-R 4×4, 2×4 blocks): I/G at the block's bottom-LEFT, up column 1, across the top, down column 2 (U). 2-wide blocks only.
   *  "rowSerp" MEJ (ME012J 8×8, ME015J 10×10): straight Ethernet chain, no leapfrog — port at the bottom-RIGHT cabinet, bottom row right→left,
   *            then row serpentine upward (3×2 / 2×2 corner blocks are a U); 1-wide strips run straight up from the port. */
  function stylePath(cab, b) {
    if (cab.pathStyle === "uLeft" && b.c1 - b.c0 === 1) { // 2-wide blocks only (the only shape in the configurator's IWA-R diagram); other widths keep the standard block path
      const out = [], W = 2;
      for (let i = 0; i < W; i++) { const c = b.c0 + i; if (i % 2 === 0) for (let r = b.r0; r <= b.r1; r++) out.push([c, r]); else for (let r = b.r1; r >= b.r0; r--) out.push([c, r]); }
      return out;
    }
    if (cab.pathStyle === "rowSerp") {
      const out = [];
      for (let r = b.r0, j = 0; r <= b.r1; r++, j++) { if (j % 2 === 0) for (let c = b.c1; c >= b.c0; c--) out.push([c, r]); else for (let c = b.c0; c <= b.c1; c++) out.push([c, r]); }
      return out;
    }
    return blockPath(b);
  }
  /* IW009B (cab.fracPorts): an I/G (1920×2160 px) is 1.5 cabinets wide × 3 tall. The configurator slices the canvas into 1920-px bands from the
   * left; a cabinet cut by a band edge feeds each neighbouring port from its own DATA connector (half a cabinet each, left half to the left port).
   * Path (IW009B 6×6 diagram): primary at the bottom of the band's whole cabinet column, up that column, across the top, down the shared column
   * (left port: whole column on the left, shared on the right; right port mirrored). A band with one cabinet column runs straight up. */
  function fracBlocks(cv, cab, d) {
    const pw = cab.pxW, bandPx = d.blockPxW, bh = Math.max(1, Math.round(d.blockPxH / cab.pxH)), totalPx = cv.w * pw, nB = Math.ceil(totalPx / bandPx), out = [];
    for (let top = cv.r1; top >= cv.r0; top -= bh) {
      const r0 = Math.max(cv.r0, top - bh + 1), r1 = top;
      for (let k = 0; k < nB; k++) {
        const x0 = k * bandPx, x1 = Math.min(totalPx, (k + 1) * bandPx), items = [];
        for (let j = 0; j < cv.w; j++) { const a = Math.max(x0, j * pw), e = Math.min(x1, (j + 1) * pw); if (e > a) items.push({ c: cv.c0 + j, frac: (e - a) / pw, left: a === j * pw }); }
        const cells = [], fracs = [], offs = [];
        const up = (it) => { for (let r = r0; r <= r1; r++) { cells.push([it.c, r]); fracs.push(it.frac); offs.push(0); } };
        if (items.length === 1) up(items[0]);
        else {
          const F = items.find((it) => it.frac === 1) || items[0], P = items.find((it) => it !== F);
          up(F);
          for (let r = r1; r >= r0; r--) { cells.push([P.c, r]); fracs.push(P.frac); offs.push(P.c > F.c ? -1 : 1); } // shared column: this port uses the half facing it
        }
        const cs = items.map((it) => it.c), w = items.reduce((a, it) => a + it.frac, 0);
        out.push({ c0: Math.min(...cs), c1: Math.max(...cs), r0, r1, w, h: r1 - r0 + 1, n: w * (r1 - r0 + 1), frac: true, band: k, cells, fracs, offs, igCell: [items.length === 1 ? items[0].c : (items.find((it) => it.frac === 1) || items[0]).c, r0] });
      }
    }
    return out;
  }
  /* Port numbering: Z-order (rows left→right from the top) unless cab.portOrder === "N" (IWB: columns of blocks left→right, each top→bottom). */
  function orderBlocks(cab, blocks) {
    if (cab.portOrder !== "N") return blocks;
    const key = (b) => (b.band != null ? b.band : b.c0);
    return blocks.map((b, i) => [b, i]).sort((x, y) => (key(x[0]) - key(y[0])) || (y[0].r1 - x[0].r1) || (x[1] - y[1])).map((x) => x[0]);
  }
  /* OCM hop class: adjacent (shares an edge), diagonal (return only, as drawn by the configurator),
   * leap (skips exactly one cabinet in a straight line). Anything else is out of OCM reach. */
  function hopKind(a, b) {
    const dc = Math.abs(a[0] - b[0]), dr = Math.abs(a[1] - b[1]);
    if (dc + dr === 1) return "adjacent";
    if (dc === 1 && dr === 1) return "diagonal";
    if ((dc === 2 && dr === 0) || (dc === 0 && dr === 2)) return "leap";
    return "far";
  }

  function allocateData(cat, cab, sbox, cols, rows) {
    const d = derived(cab); const ig = igTypeOf(cat, sbox);
    const T = tileSboxCanvases(cols, rows, cab, sbox);
    const chains = [], sboxes = [];
    const warnings = [];
    T.canvases.forEach((cv) => {
      const unit = cv.unit;
      let blocks;
      if (cab.fracPorts) blocks = fracBlocks(cv, cab, d);
      else if (sbox.portMaxPx) {
        const P = portBlocks(cab, cv.w, cv.h, T.capCells, sbox.ports);
        blocks = P.blocks.map((b) => { const o = { c0: b.c0 + cv.c0 - 1, c1: b.c1 + cv.c0 - 1, r0: b.r0 + cv.r0 - 1, r1: b.r1 + cv.r0 - 1 }; o.w = b.w; o.h = b.h; o.n = b.n; return o; });
      } else blocks = tileBlocksInRect(cv.c0, cv.c1, cv.r0, cv.r1, T.bw, T.bh);
      blocks = orderBlocks(cab, blocks);
      if (blocks.length > sbox.ports) warnings.push(`S-Box ${unit} would need ${blocks.length} ${sbox.noIG ? "Ethernet" : "I/G"} ports; ${sbox.name} has ${sbox.ports}.`);
      const k = { index: unit, ports: [], px: 0, c0: cv.c0, c1: cv.c1, r0: cv.r0, r1: cv.r1,
        regionW: cv.w * cab.pxW, regionH: cv.h * cab.pxH };
      sboxes.push(k);
      blocks.forEach((b) => {
        const i = chains.length, port = k.ports.length + 1;
        const cells = b.cells || stylePath(cab, b);
        const hops = cells.slice(1).map((c, j) => ({ from: cells[j], to: c, kind: hopKind(cells[j], c) }));
        const ret = cells.length > 1 && !cab.noReturn; // MEJ: configurator draws a straight Ethernet chain, no return to the port
        const retHop = ret ? { from: cells[cells.length - 1], to: cells[0], kind: hopKind(cells[cells.length - 1], cells[0]) } : null;
        const px = b.fracs ? b.fracs.reduce((a, f) => a + f, 0) * d.px : cells.length * d.px;
        const ch = { id: i, ctrl: unit, port, ig: i + 1, label: `S${unit}-P${port}`, igLabel: sbox.noIG ? `ETH${i + 1}` : `IG${i + 1}`, cells, px,
          pct: px / (sbox.portMaxPx || d.blockPxW * d.blockPxH), block: b, ret, retHop, hops, leaps: hops.filter((h) => h.kind === "leap").length, igCell: b.igCell || [cells[0][0], cells[0][1]] };
        if (b.fracs) { ch.fracs = b.fracs; ch.offs = b.offs; }
        k.ports.push(ch.id); k.px += px; chains.push(ch);
      });
      k.pct = k.px / sbox.maxPx;
    });
    if (cab.sboxes && !cab.sboxes.includes(sbox.id)) warnings.push(`${sbox.name} is not listed as compatible with ${cab.name} (${cab.family}). Use: ${cab.sboxes.join(", ")}.`);
    if (cab.sboxes && cab.sboxes.includes(sbox.id) && cab.sboxesMulti && sboxes.length > 1 && !cab.sboxesMulti.includes(sbox.id)) warnings.push(`${cab.name}: the Samsung configurator does not offer ${sbox.name} when a wall needs more than one S-Box (its multi-S-Box mode; ${sboxes.length} S-Boxes needed here). Use: ${cab.sboxesMulti.join(", ")}.`);
    if (sbox.portMaxPx) warnings.push(`${sbox.name}: each Ethernet port carries up to ${sbox.portMaxPx.toLocaleString("en-US")} px at 8-bit (Samsung configurator BOM; no I/G card). Port blocks and the straight cabinet-to-cabinet chain follow the configurator's ME012J 8×8 and ME015J 10×10 diagrams; other wall sizes apply the same rules and the port numbering is not verified.`);
    const igCount = sbox.noIG ? 0 : chains.length, igIncluded = (sbox.igIncluded || 0) * sboxes.length;
    const igExtra = Math.max(0, igCount - igIncluded);
    const addOn = ig.addOnSku ? { sku: ig.addOnSku, qty: Math.ceil(igExtra / (ig.addOnQty || 1)) } : null;
    if (igExtra && !addOn) warnings.push(`${igCount} I/G cards needed but ${sbox.name} ×${sboxes.length} supplies ${igIncluded}. Order ${igExtra} extra I/G card(s) — confirm SKU with Samsung.`);
    return { brand: "samsung", portPx: sbox.portMaxPx || d.blockPxW * d.blockPxH, perPort: T.bw * T.bh, blockMax: [T.bw, T.bh], chains, controllers: sboxes, warnings,
      ig: { type: ig, count: igCount, included: igIncluded, extra: igExtra, addOn }, trunk: sbox.trunk };
  }

  /* Power runs: vertical daisy chains per column. Short columns join into U-runs; tall columns split into
   * balanced segments with the longer segments at the TOP and the input at each run's lowest cabinet. */
  function runOrder(cols, rows, cap) {
    const chains = [];
    if (cap >= rows) {
      const k = Math.max(1, Math.floor(cap / rows));
      for (let c0 = 1; c0 <= cols; c0 += k) {
        const ch = [];
        for (let c = c0; c < Math.min(c0 + k, cols + 1); c++) { const up = ((c - c0) % 2) === 0; for (let i = 0; i < rows; i++) ch.push([c, up ? i + 1 : rows - i]); }
        chains.push(ch);
      }
    } else {
      const n = Math.ceil(rows / cap), base = Math.floor(rows / n), extra = rows % n;
      for (let c = 1; c <= cols; c++) {
        const lens = []; for (let s = 0; s < n; s++) lens.push(base + (s >= n - extra ? 1 : 0)); // longer segments on top
        let r = 1; lens.forEach((len) => { const ch = []; for (let i = 0; i < len; i++) ch.push([c, r + i]); r += len; chains.push(ch); });
      }
    }
    return chains;
  }

  /* The Wall IWB / IWC and IVC power routing (configurator IW006B 4×4, IW012C 6×6, IV016C 8×4 diagrams): full-capacity runs go straight up each
   * column from the bottom; the remainder rows (rows mod cap) at the TOP are joined across columns instead of leaving short stubs:
   *   1 remainder row  → horizontal runs along that row, as few as possible and balanced (IV016C 8 cols, cap 3 → 3,3,2; IW006B 4 cols, cap 3 → 2,2)
   *   k remainder rows → U-shaped runs of floor(cap/k) adjacent columns × k rows, input at the bottom-left of the strip (IW012C: cap 4, 2 rows → 2 columns)
   * When rows ≤ cap this is the ordinary runOrder (whole columns, U-joined). Strip grouping beyond the examples above is inferred. */
  function runOrderWall(cols, rows, cap) {
    if (cap >= rows) return runOrder(cols, rows, cap);
    const full = Math.floor(rows / cap), rem = rows - full * cap, chains = [];
    for (let c = 1; c <= cols; c++) for (let q = 0; q < full; q++) { const ch = []; for (let i = 1; i <= cap; i++) ch.push([c, q * cap + i]); chains.push(ch); }
    if (rem) {
      const r0 = full * cap + 1, per = rem === 1 ? cap : Math.max(1, Math.floor(cap / rem)), n = Math.ceil(cols / per);
      const base = Math.floor(cols / n), extra = cols % n; let c = 1;
      for (let g = 0; g < n; g++) {
        const len = base + (g < extra ? 1 : 0), ch = [];
        if (rem === 1) for (let i = 0; i < len; i++) ch.push([c + i, r0]);
        else for (let i = 0; i < len; i++) { if (i % 2 === 0) for (let r = r0; r < r0 + rem; r++) ch.push([c + i, r]); else for (let r = r0 + rem - 1; r >= r0; r--) ch.push([c + i, r]); }
        chains.push(ch); c += len;
      }
    }
    return chains;
  }

  function configuratorCircuits(n, wMax) { // Samsung configurator min circuits per basis (cabinet-count formula)
    const f = (v, a) => { const per = Math.floor(v * a * 0.8 / wMax); return { perCircuit: per, circuits: per ? Math.ceil(n / per) : null }; };
    return { v110: f(110, 20), v208: f(208, 20), v230x13: f(230, 13), v230x16: f(230, 16) };
  }

  function allocatePower(cat, cab, cols, rows, opts) {
    const B = electricalFor(cat, opts);
    const d = derived(cab);
    const volts = B.volts, breakerA = B.breakerA;
    const circuitLimit = opts.circuitBasis === "max" ? B.circuitWMax : B.circuitW;
    const loadPer = d.maxW;
    const chainLimit = cab[B.chainKey];
    const capCircuit = Math.floor(circuitLimit / loadPer);
    const runCap = Math.max(1, Math.min(chainLimit, capCircuit));
    const limitedBy = chainLimit <= capCircuit ? `Samsung ${B.high ? "220 V" : "110 V"} daisy-chain limit (${(cab.chainSrc || "manual").toUpperCase()})` : `${breakerA} A circuit capacity`;
    const wall = cab.powerLayout === "wall";
    const raw = wall ? runOrderWall(cols, rows, runCap) : runOrder(cols, rows, runCap);
    const maxRuns = B.maxRuns;
    const runs = [], circuits = [];
    let cur = null;
    raw.forEach((cells) => {
      const load = cells.length * loadPer;
      if (!cur || cur.runs.length >= maxRuns || cur.load + load > circuitLimit + 1e-9) { cur = { index: circuits.length + 1, runs: [], load: 0, maxW: 0, avgW: 0, cabs: 0 }; circuits.push(cur); }
      const letter = LETTERS[cur.runs.length];
      const run = { id: runs.length, circuit: cur.index, letter, label: `CKT ${cur.index}${letter}`, cells, maxW: load, avgW: d.avgW != null ? cells.length * d.avgW : null, load };
      cur.runs.push(run.id); cur.load += load; cur.maxW += load; cur.avgW += run.avgW || 0; cur.cabs += cells.length; runs.push(run);
    });
    circuits.forEach((k) => { k.amps = k.load / volts; k.pctBreaker = k.amps / breakerA; k.receptacle = k.runs.length <= 1 ? "Single" : k.runs.length === 2 ? "Duplex" : "Quad"; });
    const wallRem = wall && runCap < rows && rows % runCap !== 0;
    return { wallRem, loadPer, circuitLimit, capCircuit, runCap, chainLimit, limitedBy, runs, circuits, volts, breakerA, chainKey: B.chainKey, basis: `${volts}V/${breakerA}A`, basisLabel: B.label,
      configurator: configuratorCircuits(cols * rows, d.maxW) };
  }

  function bomFor(cat, cab, sbox, data, power, n) {
    const ig = data.ig; const units = data.controllers.length; const blocks = data.chains.length;
    const items = [
      { item: `${cab.name} cabinet${cab.model ? " (" + cab.model + ")" : ""}`, qty: n, note: "+ spare per Samsung configurator (typically 1)" },
      { item: `S-Box ${sbox.name}`, qty: units, note: "+1 spare (configurator lists one)" },
    ];
    if (!sbox.noIG) items.push({ item: `I/G card — ${ig.type.name}`, qty: ig.count, note: `${ig.type.sku}. ${ig.included} supplied with ${units}× ${sbox.name}${ig.extra ? `; ${ig.extra} extra needed` : ""}` });
    if (ig.addOn) items.push({ item: `Additional I/G pack ${ig.addOn.sku}`, qty: ig.addOn.qty, note: "2 I/G + 2 Module RX + Module TX + 4 OCM per pack (configurator line item)" });
    if (sbox.noIG) {
      items.push({ item: "Cat7 STP Ethernet S-Box port → first cabinet", qty: blocks, note: `Direct port connection, no I/G card (SBB-CJ4J: 16× 1G Ethernet, ≤${(sbox.portMaxPx || 0).toLocaleString("en-US")} px each at 8-bit — Samsung configurator BOM)` });
      items.push({ item: "Data cable cabinet → cabinet", qty: n - blocks, note: "Inter-cabinet data cable per Samsung MEJ install guide — not verified in this planner" });
      const rets = data.chains.filter((c) => c.ret).length;
      if (rets) items.push({ item: "Return data cable last cabinet → S-Box port (redundancy)", qty: rets, note: "Samsung lists forward / reverse 1G transmission for redundancy" });
    } else items.push(sbox.trunk === "fiber"
      ? { item: "Fiber trunk S-Box ONE CONNECT → I/G", qty: blocks, note: sbox.id === "SBB-CS4BPGS" ? "Optical cable + QSFP+ modules (2 per link, sold separately; up to 10 km)" : "Optical cable per port (not provided)" }
      : { item: "Copper HDBT trunk S-Box → I/G (Cat6 STP or better)", qty: blocks, note: "15–100 m each (Samsung manual)" });
    if (!sbox.noIG) {
      items.push({ item: "OCM cable I/G Forward → first cabinet", qty: blocks, note: "" });
      items.push({ item: "OCM cable cabinet → cabinet", qty: n - blocks, note: "" });
      items.push({ item: "OCM cable last cabinet → I/G Reverse (redundancy)", qty: data.chains.filter((c) => c.ret).length, note: "Samsung manual \"connecting cable for redundancy\"" });
    }
    items.push({ item: "Power extension cable cabinet → cabinet", qty: n - power.runs.length, note: "Never use POWER OUT of the last cabinet" });
    items.push({ item: "Power feeds (one per daisy chain)", qty: power.runs.length, note: `${power.circuits.length} × ${power.breakerA} A circuits @ ${power.volts} V` });
    const meta = samsungMeta(cat), jig = cab.jig !== undefined ? cab.jig : meta.jig; if (jig) items.push({ item: `Jig ${jig}`, qty: 1, note: "Configurator line item" });
    return items;
  }

  function compute(cat, cfg) {
    const cab = cat.cabinets.find((x) => x.id === cfg.cabId);
    const sbox = cat.controllers.find((x) => x.id === cfg.ctrlId);
    if (!cab) throw new Error("Unknown cabinet " + cfg.cabId);
    if (!sbox) throw new Error("Unknown S-Box " + cfg.ctrlId);
    const cols = Math.max(1, cfg.cols | 0), rows = Math.max(1, cfg.rows | 0);
    const EL = electricalFor(cat, cfg);
    const opts = { volts: EL.volts, breakerAmps: EL.breakerA, circuitBasis: cfg.circuitBasis === "max" ? "max" : "nec" };
    const d = derived(cab); const n = cols * rows;
    const data = allocateData(cat, cab, sbox, cols, rows);
    const power = allocatePower(cat, cab, cols, rows, opts);
    const wMm = cols * cab.wMm, hMm = rows * cab.hMm;
    const units = data.controllers.length;
    const summary = {
      cabinets: n, cols, rows, wMm, hMm, wFt: wMm / 304.8, hFt: hMm / 304.8, diagIn: Math.sqrt(wMm * wMm + hMm * hMm) / 25.4, areaM2: n * d.area,
      resW: cols * cab.pxW, resH: rows * cab.pxH, px: n * d.px, kg: n * cab.kg, lbs: n * cab.lbs,
      maxW: n * d.maxW, avgW: d.avgW != null ? n * d.avgW : null, maxA: n * d.maxW / power.volts, avgA: d.avgW != null ? n * d.avgW / power.volts : null,
      designVA: n * d.maxW, designA: n * d.maxW / power.volts, btuMax: n * d.btuMax, btuAvg: d.btuAvg != null ? n * d.btuAvg : null,
      controllers: units, units, ctrlLabel: `${units}× Samsung ${sbox.name}`, dataRuns: data.chains.length, igs: data.ig.count,
      circuits: power.circuits.length, powerRuns: power.runs.length
    };
    const warnings = [].concat(data.warnings);
    if (cab.chainByCableM) warnings.push(`${cab.name}: daisy-chain limit depends on the power-cable length (Samsung configurator: ${Object.keys(cab.chainByCableM).map((m) => `${cab.chainByCableM[m]} cabinets at ${m} m`).join(", ")}). Planner uses ${cab[power.chainKey]} (${Object.keys(cab.chainByCableM)[0]} m run) — reduce the chain for longer cable runs.${power.volts >= 200 ? " The configurator's cable-length steps are published for the 110 V basis; the 208 V cable-length behavior is not published — confirm with Samsung." : ""}`);
    if (power.wallRem) warnings.push(`${cab.name}: the ${power.runCap}-cabinet chain does not divide ${rows} rows — the remainder rows at the top are joined across columns as in the Samsung configurator's IW006B / IW012C / IV016C diagrams; grouping for other sizes is inferred.`);
    if (cab.fracPorts && (cols % 3 || rows % 3)) warnings.push(`${cab.name}: I/G bands (1.5 cabinets wide) and shared cabinets follow the Samsung configurator's 6×6 diagram; partial bands at ${cols}×${rows} apply the same 1920-px slicing (planner estimate).`);
    if (cab.pathStyle === "uLeft" && Math.floor(cab.igBlockPx[0] / cab.pxW) !== 2) warnings.push(`${cab.name}: the Samsung configurator's IWA-R data path (U-shape, I/G bottom-left) was only seen for IW008A-R's 2-wide blocks; ${cab.name} blocks are ${Math.floor(cab.igBlockPx[0] / cab.pxW)} wide and use the standard block path (planner estimate).`);
    if (d.chainSrc !== "configurator") warnings.push(`${cab.name}: daisy-chain limit (${cab.chain110} @110 V / ${cab.chain220} @220 V) is from the Samsung ${d.chainSrc === "manual" ? "user manual" : "spec"}; not yet cross-checked in the Samsung Display Configurator.`);
    if (cab.id.startsWith("IE0") && cab.family === "IEA" && d.chainSrc === "configurator") warnings.push(`${cab.name}: Samsung configurator allows ${cab.chain110} per daisy chain at 110 V (${cab.chain220} at 220 V); the IEA manual lists 3 / 6. Planner follows the stricter configurator value.`);
    const cells = {};
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) cells[c + "," + r] = { c, r };
    data.chains.forEach((ch) => ch.cells.forEach(([c, r], i) => { const cl = cells[c + "," + r], o = ch.offs ? ch.offs[i] : 0; // shared cabinet (IW009B): left half → dChain, right half → dChain2
      if (o > 0) Object.assign(cl, { dChain2: ch.id, dStep2: i + 1 }); else if (o < 0 || cl.dChain == null) Object.assign(cl, { dChain: ch.id, dStep: i + 1 }); else Object.assign(cl, { dChain2: ch.id, dStep2: i + 1 }); }));
    data.chains.forEach((ch) => { cells[ch.igCell[0] + "," + ch.igCell[1]].ig = ch.id; });
    power.runs.forEach((ru) => ru.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { pRun: ru.id, pStep: i + 1 })));
    const res = { brand: "samsung", cab, ctrl: sbox, cfg: Object.assign({ cols, rows }, opts), derived: Object.assign({ run110: power.runCap, run110Src: d.chainSrc, runCap: power.runCap, runSrc: d.chainSrc }, d), data, power, summary, warnings, cells };
    res.bom = bomFor(cat, cab, sbox, data, power, n);
    return res;
  }

  function recommend(cat, cfg) {
    const cab = cat.cabinets.find((x) => x.id === cfg.cabId);
    const list = cat.controllers.filter((s) => s.brand === "samsung" && (!cab || !cab.sboxes || cab.sboxStrict === false || cab.sboxes.includes(s.id)));
    const out = list.map((ctrl) => { const r = compute(cat, Object.assign({}, cfg, { ctrlId: ctrl.id })); const n = r.data.controllers.length;
      return { ctrl, cards: n, count: n, ports: r.data.chains.length, warn: r.data.warnings.length, def: cab && cab.defaultSbox === ctrl.id ? 0 : 1 }; });
    out.sort((a, b) => (a.count - b.count) || (a.warn - b.warn) || (a.def - b.def) || ((a.ctrl.tier || 1) - (b.ctrl.tier || 1)));
    return out;
  }

  const api = { compute, recommend, tileBlocks, tileSboxCanvases, sboxTileSize, sboxCanvas, blockPath, leapOrder, hopKind, runOrder, configuratorCircuits, igTypeOf, BASES, electricalFor, isWall,
    /* mixed sizes: extra read-only exports for js/mixed-samsung.js; no behavior change. */
    stylePath, orderBlocks, derived, samsungMeta, bomFor, runOrderWall };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSSamsung = api;
})(typeof self !== "undefined" ? self : this);
