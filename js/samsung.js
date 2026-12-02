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
  const BASES = { // planning bases offered in the UI
    nec120: { volts: 120, chainKey: "chain110", label: "120 V / 20 A (NEC)" },
    cfg110: { volts: 110, chainKey: "chain110", label: "110 V / 20 A (Samsung configurator basis)" },
    cfg208: { volts: 208, chainKey: "chain220", label: "208 V / 20 A (Samsung configurator basis)" }
  };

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
      const nom = partitionRect(sbCols, sbRows, capCells, sbox.ports).blocks[0];
      return { bw: nom ? nom.w : 1, bh: nom ? nom.h : 1, pbW: 1, pbH: 1, sbCols, sbRows, maxW, maxH, capCells, portMaxPx: sbox.portMaxPx };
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
      if (sbox.portMaxPx) {
        const P = partitionRect(cv.w, cv.h, T.capCells, sbox.ports);
        blocks = P.blocks.map((b) => { const o = { c0: b.c0 + cv.c0 - 1, c1: b.c1 + cv.c0 - 1, r0: b.r0 + cv.r0 - 1, r1: b.r1 + cv.r0 - 1 }; o.w = b.w; o.h = b.h; o.n = b.n; return o; });
      } else blocks = tileBlocksInRect(cv.c0, cv.c1, cv.r0, cv.r1, T.bw, T.bh);
      if (blocks.length > sbox.ports) warnings.push(`S-Box ${unit} would need ${blocks.length} ${sbox.noIG ? "Ethernet" : "I/G"} ports; ${sbox.name} has ${sbox.ports}.`);
      const k = { index: unit, ports: [], px: 0, c0: cv.c0, c1: cv.c1, r0: cv.r0, r1: cv.r1,
        regionW: cv.w * cab.pxW, regionH: cv.h * cab.pxH };
      sboxes.push(k);
      blocks.forEach((b) => {
        const i = chains.length, port = k.ports.length + 1;
        const cells = blockPath(b);
        const hops = cells.slice(1).map((c, j) => ({ from: cells[j], to: c, kind: hopKind(cells[j], c) }));
        const retHop = cells.length > 1 ? { from: cells[cells.length - 1], to: cells[0], kind: hopKind(cells[cells.length - 1], cells[0]) } : null;
        const px = cells.length * d.px;
        const ch = { id: i, ctrl: unit, port, ig: i + 1, label: `S${unit}-P${port}`, igLabel: sbox.noIG ? `ETH${i + 1}` : `IG${i + 1}`, cells, px,
          pct: px / (sbox.portMaxPx || d.blockPxW * d.blockPxH), block: b, ret: cells.length > 1, retHop, hops, leaps: hops.filter((h) => h.kind === "leap").length, igCell: [b.c1, b.r0] };
        k.ports.push(ch.id); k.px += px; chains.push(ch);
      });
      k.pct = k.px / sbox.maxPx;
    });
    if (cab.sboxes && !cab.sboxes.includes(sbox.id)) warnings.push(`${sbox.name} is not listed as compatible with ${cab.name} (${cab.family}). Use: ${cab.sboxes.join(", ")}.`);
    if (cab.sboxes && cab.sboxes.includes(sbox.id) && cab.sboxesMulti && sboxes.length > 1 && !cab.sboxesMulti.includes(sbox.id)) warnings.push(`${cab.name}: the Samsung configurator does not offer ${sbox.name} when a wall needs more than one S-Box (its multi-S-Box mode; ${sboxes.length} S-Boxes needed here). Use: ${cab.sboxesMulti.join(", ")}.`);
    if (cab.chainByCableM) warnings.push(`${cab.name}: daisy-chain limit depends on the power-cable length (Samsung configurator: ${Object.keys(cab.chainByCableM).map((m) => `${cab.chainByCableM[m]} cabinets at ${m} m`).join(", ")}). Planner uses ${cab.chain110} (${Object.keys(cab.chainByCableM)[0]} m run) — reduce the chain for longer cable runs.`);
    if (sbox.portMaxPx) warnings.push(`${sbox.name}: each Ethernet port carries up to ${sbox.portMaxPx.toLocaleString("en-US")} px (no I/G card). The planner splits the canvas into the fewest rectangular port blocks within that budget — block shapes and the cabinet-to-cabinet data cabling are planner estimates; confirm in the Samsung configurator / MEJ install guide.`);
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

  function configuratorCircuits(n, wMax) { // Samsung configurator min circuits per basis (cabinet-count formula)
    const f = (v, a) => { const per = Math.floor(v * a * 0.8 / wMax); return { perCircuit: per, circuits: per ? Math.ceil(n / per) : null }; };
    return { v110: f(110, 20), v208: f(208, 20), v230x13: f(230, 13), v230x16: f(230, 16) };
  }

  function allocatePower(cat, cab, cols, rows, opts) {
    const E = samsungMeta(cat).electrical || { breakerA: 20, necFactor: 0.8, maxRunsPerCircuit: 4 };
    const B = BASES[opts.samBasis] || BASES.nec120;
    const d = derived(cab);
    const volts = B.volts, breakerA = E.breakerA || 20;
    const circuitLimit = volts * breakerA * (opts.circuitBasis === "max" ? 1 : (E.necFactor || 0.8));
    const loadPer = d.maxW;
    const chainLimit = cab[B.chainKey];
    const capCircuit = Math.floor(circuitLimit / loadPer);
    const runCap = Math.max(1, Math.min(chainLimit, capCircuit));
    const limitedBy = chainLimit <= capCircuit ? `Samsung ${B.chainKey === "chain110" ? "110 V" : "220 V"} daisy-chain limit (${(cab.chainSrc || "manual").toUpperCase()})` : "20 A circuit capacity";
    const raw = runOrder(cols, rows, runCap);
    const maxRuns = E.maxRunsPerCircuit || 4;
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
    return { loadPer, circuitLimit, capCircuit, runCap, chainLimit, limitedBy, runs, circuits, volts, breakerA, basis: opts.samBasis || "nec120", basisLabel: B.label,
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
      items.push({ item: "Cat7 STP Ethernet S-Box port → first cabinet", qty: blocks, note: "Direct port connection, no I/G card (SBB-CJ4J: 16× 1G Ethernet, ≤650,000 px each)" });
      items.push({ item: "Data cable cabinet → cabinet", qty: n - blocks, note: "Inter-cabinet data cable per Samsung MEJ install guide — not verified in this planner" });
      items.push({ item: "Return data cable last cabinet → S-Box port (redundancy)", qty: data.chains.filter((c) => c.ret).length, note: "Samsung lists forward / reverse 1G transmission for redundancy" });
    } else items.push(sbox.trunk === "fiber"
      ? { item: "Fiber trunk S-Box ONE CONNECT → I/G", qty: blocks, note: sbox.id === "SBB-CS4BPGS" ? "Optical cable + QSFP+ modules (2 per link, sold separately; up to 10 km)" : "Optical cable per port (not provided)" }
      : { item: "Copper HDBT trunk S-Box → I/G (Cat6 STP or better)", qty: blocks, note: "15–100 m each (Samsung manual)" });
    if (!sbox.noIG) {
      items.push({ item: "OCM cable I/G Forward → first cabinet", qty: blocks, note: "" });
      items.push({ item: "OCM cable cabinet → cabinet", qty: n - blocks, note: "" });
      items.push({ item: "OCM cable last cabinet → I/G Reverse (redundancy)", qty: data.chains.filter((c) => c.ret).length, note: "Samsung manual \"connecting cable for redundancy\"" });
    }
    items.push({ item: "Power extension cable cabinet → cabinet", qty: n - power.runs.length, note: "Never use POWER OUT of the last cabinet" });
    items.push({ item: "Power feeds (one per daisy chain)", qty: power.runs.length, note: `${power.circuits.length} × 20 A circuits @ ${power.volts} V` });
    const meta = samsungMeta(cat), jig = cab.jig !== undefined ? cab.jig : meta.jig; if (jig) items.push({ item: `Jig ${jig}`, qty: 1, note: "Configurator line item" });
    return items;
  }

  function compute(cat, cfg) {
    const cab = cat.cabinets.find((x) => x.id === cfg.cabId);
    const sbox = cat.controllers.find((x) => x.id === cfg.ctrlId);
    if (!cab) throw new Error("Unknown cabinet " + cfg.cabId);
    if (!sbox) throw new Error("Unknown S-Box " + cfg.ctrlId);
    const cols = Math.max(1, cfg.cols | 0), rows = Math.max(1, cfg.rows | 0);
    const opts = { samBasis: BASES[cfg.samBasis] ? cfg.samBasis : "nec120", circuitBasis: cfg.circuitBasis === "max" ? "max" : "nec" };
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
    if (d.chainSrc !== "configurator") warnings.push(`${cab.name}: daisy-chain limit (${cab.chain110} @110 V / ${cab.chain220} @220 V) is from the Samsung ${d.chainSrc === "manual" ? "user manual" : "spec"}; not yet cross-checked in the Samsung Display Configurator.`);
    if (cab.id.startsWith("IE0") && cab.family === "IEA" && d.chainSrc === "configurator") warnings.push(`${cab.name}: Samsung configurator allows ${cab.chain110} per daisy chain at 110 V (${cab.chain220} at 220 V); the IEA manual lists 3 / 6. Planner follows the stricter configurator value.`);
    const cells = {};
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) cells[c + "," + r] = { c, r };
    data.chains.forEach((ch) => ch.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { dChain: ch.id, dStep: i + 1 })));
    data.chains.forEach((ch) => { cells[ch.igCell[0] + "," + ch.igCell[1]].ig = ch.id; });
    power.runs.forEach((ru) => ru.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { pRun: ru.id, pStep: i + 1 })));
    const res = { brand: "samsung", cab, ctrl: sbox, cfg: Object.assign({ cols, rows }, opts), derived: Object.assign({ run110: power.runCap, run110Src: d.chainSrc }, d), data, power, summary, warnings, cells };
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

  const api = { compute, recommend, tileBlocks, tileSboxCanvases, sboxTileSize, sboxCanvas, blockPath, leapOrder, hopKind, runOrder, configuratorCircuits, igTypeOf, BASES, isWall };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSSamsung = api;
})(typeof self !== "undefined" ? self : this);
