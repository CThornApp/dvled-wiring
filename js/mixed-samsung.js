/* connectION — Samsung allocator for MIXED cabinet sizes (e.g. IEA + IEA-F, IFR + IFR-F). Samsung only (uses samsung.js helpers, never calc.js).
 * Data: I/G blocks stay rectangles of whole cabinets ≤ 1920×1080 px, tiled from the TOP-LEFT like samsung.js, but block edges are found by
 *   adding the actual column pixel widths / row pixel heights (a 160-px -F column is a quarter of a 640-px column). S-Box canvases group
 *   the same number of blocks per S-Box as the full-size cabinet (≤ S-Box max width/height). Paths inside each block: samsung.js stylePath.
 * Power: Samsung publishes daisy-chain limits for the -F cabinets, so each run uses its own cabinet's limit. Runs follow samsung.js runOrder
 *   within each band of adjacent columns that hold the same cabinet model; different models are never put on one daisy chain (planner assumption).
 * Not verified in the Samsung Display Configurator for mixed walls. */
(function (root) {
  "use strict";
  const Sam = (typeof module !== "undefined" && module.exports) ? require("./samsung.js") : root.IVSSamsung;
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function bands(sizes, limit) { // sizes[i] px, greedy consecutive groups whose sum ≤ limit (each group ≥ 1 item)
    const out = []; let cur = null, s = 0;
    sizes.forEach((v, i) => { if (cur && s + v > limit) { out.push(cur); cur = null; s = 0; } if (!cur) cur = []; cur.push(i); s += v; });
    if (cur) out.push(cur);
    return out;
  }

  function allocateData(cat, base, sbox, L, cabAt, dOf) {
    const db = Sam.derived(base), ig = Sam.igTypeOf(cat, sbox), warnings = [];
    if (base.fracPorts || sbox.portMaxPx) return { error: `Mixed cabinet sizes are not modeled for ${base.name} with ${sbox.name}.` };
    const S = Sam.sboxTileSize(base, sbox);
    const colIdx = []; for (let c = 1; c <= L.cols; c++) colIdx.push(c);
    const rowIdxTop = []; for (let r = L.rows; r >= 1; r--) rowIdxTop.push(r);
    const xb = bands(colIdx.map((c) => L.colPxW[c]), db.blockPxW).map((g) => g.map((i) => colIdx[i]));   // left → right
    const yb = bands(rowIdxTop.map((r) => L.rowPxH[r]), db.blockPxH).map((g) => g.map((i) => rowIdxTop[i])); // top → bottom
    const pxSum = (list, arr) => list.reduce((a, i) => a + arr[i], 0);
    const groupBands = (bs, per, maxPx, arr) => { const out = []; let cur = null, s = 0;
      bs.forEach((b) => { const p = pxSum(b, arr); if (cur && (cur.length >= per || s + p > maxPx)) { out.push(cur); cur = null; s = 0; } if (!cur) cur = []; cur.push(b); s += p; });
      if (cur) out.push(cur); return out; };
    const cx = groupBands(xb, S.pbW, S.maxW, L.colPxW), cy = groupBands(yb, S.pbH, S.maxH, L.rowPxH);
    const chains = [], sboxes = [];
    let unit = 0;
    cy.forEach((ybs) => cx.forEach((xbs) => {
      unit++;
      const allC = [].concat(...xbs), allR = [].concat(...ybs);
      const k = { index: unit, ports: [], px: 0, c0: Math.min(...allC), c1: Math.max(...allC), r0: Math.min(...allR), r1: Math.max(...allR),
        regionW: pxSum(allC, L.colPxW), regionH: pxSum(allR, L.rowPxH) };
      sboxes.push(k);
      let blocks = [];
      ybs.forEach((yr) => xbs.forEach((xc) => { const b = { c0: Math.min(...xc), c1: Math.max(...xc), r0: Math.min(...yr), r1: Math.max(...yr) }; b.w = b.c1 - b.c0 + 1; b.h = b.r1 - b.r0 + 1; b.n = b.w * b.h; blocks.push(b); }));
      blocks = Sam.orderBlocks(base, blocks);
      if (blocks.length > sbox.ports) warnings.push(`S-Box ${unit} would need ${blocks.length} I/G ports; ${sbox.name} has ${sbox.ports}.`);
      blocks.forEach((b) => {
        const i = chains.length, port = k.ports.length + 1;
        const cells = Sam.stylePath(base, b);
        const hops = cells.slice(1).map((c, j) => ({ from: cells[j], to: c, kind: Sam.hopKind(cells[j], c) }));
        const ret = cells.length > 1 && !base.noReturn;
        const retHop = ret ? { from: cells[cells.length - 1], to: cells[0], kind: Sam.hopKind(cells[cells.length - 1], cells[0]) } : null;
        const px = cells.reduce((a, x) => a + dOf(cabAt(x)).px, 0);
        const bw = pxSum(Array.from({ length: b.w }, (_, j) => b.c0 + j), L.colPxW), bh = pxSum(Array.from({ length: b.h }, (_, j) => b.r0 + j), L.rowPxH);
        if (bw > db.blockPxW || bh > db.blockPxH) warnings.push(`I/G block at C${b.c0}-R${b.r0} is ${bw}×${bh} px — over the ${db.blockPxW}×${db.blockPxH} I/G limit.`);
        const types = [...new Set(cells.map((x) => cabAt(x).id))];
        const ch = { id: i, ctrl: unit, port, ig: i + 1, label: `S${unit}-P${port}`, igLabel: `IG${i + 1}`, cells, px, pct: px / (db.blockPxW * db.blockPxH),
          block: Object.assign({}, b, { pxW: bw, pxH: bh }), ret, retHop, hops, leaps: hops.filter((h) => h.kind === "leap").length, igCell: [cells[0][0], cells[0][1]], mixedTypes: types };
        k.ports.push(ch.id); k.px += px; chains.push(ch);
      });
      k.pct = k.px / sbox.maxPx;
    }));
    const allCabs = [...new Set(Object.values(L.cell).map((c) => c.id))];
    allCabs.forEach((id) => { const cab = cat.cabinets.find((c) => c.id === id); if (cab.sboxes && !cab.sboxes.includes(sbox.id)) warnings.push(`${sbox.name} is not listed as compatible with ${cab.name} (${cab.family}). Use: ${cab.sboxes.join(", ")}.`); });
    const igCount = chains.length, igIncluded = (sbox.igIncluded || 0) * sboxes.length, igExtra = Math.max(0, igCount - igIncluded);
    const addOn = ig.addOnSku ? { sku: ig.addOnSku, qty: Math.ceil(igExtra / (ig.addOnQty || 1)) } : null;
    if (igExtra && !addOn) warnings.push(`${igCount} I/G cards needed but ${sbox.name} ×${sboxes.length} supplies ${igIncluded}. Order ${igExtra} extra I/G card(s) — confirm SKU with Samsung.`);
    const bwMax = Math.max(...chains.map((c) => c.block.w)), bhMax = Math.max(...chains.map((c) => c.block.h));
    return { brand: "samsung", portPx: db.blockPxW * db.blockPxH, perPort: "varies", blockMax: [bwMax, bhMax], chains, controllers: sboxes, warnings,
      ig: { type: ig, count: igCount, included: igIncluded, extra: igExtra, addOn }, trunk: sbox.trunk };
  }

  function allocatePower(cat, base, L, opts, cabAt, dOf) {
    const B = Sam.electricalFor(cat, opts);
    const volts = B.volts, breakerA = B.breakerA;
    const circuitLimit = opts.circuitBasis === "max" ? B.circuitWMax : B.circuitW;
    const sig = (c) => { const s = []; for (let r = 1; r <= L.rows; r++) s.push(cabAt([c, r]).id); return s.join("|"); };
    const groups = []; // bands of adjacent columns with the same cabinet models top-to-bottom
    for (let c = 1; c <= L.cols; c++) { const g = groups[groups.length - 1]; if (g && g.sig === sig(c)) g.c1 = c; else groups.push({ c0: c, c1: c, sig: sig(c) }); }
    const raw = [], caps = [];
    groups.forEach((g) => {
      const cabs = [...new Set(g.sig.split("|"))].map((id) => cat.cabinets.find((x) => x.id === id));
      const chainLimit = Math.min(...cabs.map((x) => x[B.chainKey])), capCircuit = Math.min(...cabs.map((x) => Math.floor(circuitLimit / Sam.derived(x).maxW)));
      const cap = Math.max(1, Math.min(chainLimit, capCircuit));
      caps.push({ cabs: cabs.map((x) => x.name).join(" + "), cap, chainLimit, capCircuit, cols: [g.c0, g.c1] });
      const wall = base.powerLayout === "wall";
      (wall ? Sam.runOrderWall : Sam.runOrder)(g.c1 - g.c0 + 1, L.rows, cap).forEach((ch) => raw.push(ch.map(([c, r]) => [c + g.c0 - 1, r])));
    });
    const runs = [], circuits = []; let cur = null;
    raw.forEach((cells) => {
      const cabs = cells.map(cabAt), load = cabs.reduce((a, x) => a + dOf(x).maxW, 0);
      if (!cur || cur.runs.length >= B.maxRuns || cur.load + load > circuitLimit + 1e-9) { cur = { index: circuits.length + 1, runs: [], load: 0, maxW: 0, avgW: 0, cabs: 0 }; circuits.push(cur); }
      const letter = LETTERS[cur.runs.length];
      const avg = cabs.every((x) => dOf(x).avgW != null) ? cabs.reduce((a, x) => a + dOf(x).avgW, 0) : null;
      const run = { id: runs.length, circuit: cur.index, letter, label: `CKT ${cur.index}${letter}`, cells, maxW: load, avgW: avg, load, cab: cabs[0].id };
      cur.runs.push(run.id); cur.load += load; cur.maxW += load; cur.avgW += avg || 0; cur.cabs += cells.length; runs.push(run);
    });
    circuits.forEach((k) => { k.amps = k.load / volts; k.pctBreaker = k.amps / breakerA; k.receptacle = k.runs.length <= 1 ? "Single" : k.runs.length === 2 ? "Duplex" : "Quad"; });
    const baseCap = caps.find((x) => x.cabs === base.name) || caps[0];
    const limitedBy = caps.map((x) => `${x.cabs}: ${x.cap} (${x.chainLimit <= x.capCircuit ? `Samsung ${B.high ? "220 V" : "110 V"} daisy-chain limit` : `${breakerA} A circuit capacity`})`).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
    // configurator min-circuit reference, per cabinet model then summed
    const byType = {}; Object.values(L.cell).forEach((x) => { byType[x.id] = byType[x.id] || { n: 0, w: Sam.derived(x).maxW }; byType[x.id].n++; });
    const conf = {}; ["v110", "v208", "v230x13", "v230x16"].forEach((k) => { let tot = 0; Object.values(byType).forEach((t) => { const c = Sam.configuratorCircuits(t.n, t.w)[k]; tot = (tot == null || c.circuits == null) ? null : tot + c.circuits; }); conf[k] = { circuits: tot }; });
    return { wallRem: false, loadPer: Sam.derived(base).maxW, circuitLimit, capCircuit: baseCap.capCircuit, runCap: baseCap.cap, chainLimit: baseCap.chainLimit, limitedBy, runs, circuits, volts, breakerA,
      chainKey: B.chainKey, basis: `${volts}V/${breakerA}A`, basisLabel: B.label, configurator: conf, caps };
  }

  function compute(cat, cfg, L) {
    const base = L.base, sbox = cat.controllers.find((x) => x.id === cfg.ctrlId);
    if (!sbox) throw new Error("Unknown S-Box " + cfg.ctrlId);
    const EL = Sam.electricalFor(cat, cfg);
    const opts = { volts: EL.volts, breakerAmps: EL.breakerA, circuitBasis: cfg.circuitBasis === "max" ? "max" : "nec" };
    const cabAt = ([c, r]) => L.cell[c + "," + r];
    const dc = {}; const dOf = (cab) => dc[cab.id] || (dc[cab.id] = Sam.derived(cab));
    const data = allocateData(cat, base, sbox, L, cabAt, dOf);
    if (data.error) throw new Error(data.error);
    const power = allocatePower(cat, base, L, opts, cabAt, dOf);
    const cellsArr = Object.values(L.cell), sum = (f) => cellsArr.reduce((a, c) => a + f(c), 0), n = cellsArr.length;
    let resW = 0; for (let c = 1; c <= L.cols; c++) resW += L.colPxW[c];
    let resH = 0; for (let r = 1; r <= L.rows; r++) resH += L.rowPxH[r];
    const avgKnown = cellsArr.every((c) => dOf(c).avgW != null);
    const maxW = sum((c) => dOf(c).maxW);
    const summary = {
      cabinets: n, cols: L.cols, rows: L.rows, wMm: L.wMm, hMm: L.hMm, wFt: L.wMm / 304.8, hFt: L.hMm / 304.8, diagIn: Math.sqrt(L.wMm * L.wMm + L.hMm * L.hMm) / 25.4, areaM2: sum((c) => dOf(c).area),
      resW, resH, px: sum((c) => dOf(c).px), kg: sum((c) => c.kg), lbs: sum((c) => c.lbs),
      maxW, avgW: avgKnown ? sum((c) => dOf(c).avgW) : null, maxA: maxW / power.volts, avgA: avgKnown ? sum((c) => dOf(c).avgW) / power.volts : null,
      designVA: maxW, designA: maxW / power.volts, btuMax: sum((c) => dOf(c).btuMax), btuAvg: avgKnown ? sum((c) => dOf(c).btuAvg) : null,
      controllers: data.controllers.length, units: data.controllers.length, ctrlLabel: `${data.controllers.length}× Samsung ${sbox.name}`, dataRuns: data.chains.length, igs: data.ig.count,
      circuits: power.circuits.length, powerRuns: power.runs.length, fullCabinets: L.fullCount, smallCabinets: L.smallCount
    };
    const warnings = [].concat(data.warnings);
    const notes = [
      "DATA (planner assumption, not verified in the Samsung Display Configurator): full-size and -F cabinets of the same pitch share I/G blocks; block edges are set by adding actual pixel widths (≤ 1920×1080 px per I/G).",
      "POWER: each daisy chain holds one cabinet model and uses that model's published Samsung chain limit; full-size and -F columns are not joined on one chain (planner assumption)."
    ];
    warnings.push("Samsung manual: \"one pitch/type per S-Box\". Full-size and -F cabinets here are the same pitch; confirm with Samsung that they may share an S-Box / I/G block.");
    Object.keys(L.counts).forEach((id) => { const cab = cat.cabinets.find((c) => c.id === id); if (cab.chainSrc && cab.chainSrc !== "configurator") warnings.push(`${cab.name}: daisy-chain limit (${cab.chain110} @110 V / ${cab.chain220} @220 V) is from the Samsung ${cab.chainSrc === "manual" ? "user manual" : "spec"}; not yet cross-checked in the Samsung Display Configurator.`); });
    const cells = {};
    for (let c = 1; c <= L.cols; c++) for (let r = 1; r <= L.rows; r++) { const cab = L.cell[c + "," + r]; cells[c + "," + r] = { c, r, cab, d: dOf(cab) }; }
    data.chains.forEach((ch) => ch.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { dChain: ch.id, dStep: i + 1 })));
    data.chains.forEach((ch) => { cells[ch.igCell[0] + "," + ch.igCell[1]].ig = ch.id; });
    power.runs.forEach((ru) => ru.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { pRun: ru.id, pStep: i + 1 })));
    const db = dOf(base);
    const res = { brand: "samsung", cab: base, ctrl: sbox, cfg: Object.assign({ cols: L.cols, rows: L.rows }, opts), derived: Object.assign({ run110: power.runCap, run110Src: db.chainSrc, runCap: power.runCap, runSrc: db.chainSrc }, db), data, power, summary, warnings, cells, mixedNotes: notes };
    const bom = Sam.bomFor(cat, base, sbox, data, power, n);
    bom.splice(0, 1, ...Object.keys(L.counts).map((id) => { const cab = cat.cabinets.find((c) => c.id === id); return { item: `${cab.name} cabinet${cab.model ? " (" + cab.model + ")" : ""}${id === base.id ? "" : ` — ${cab.wMm}×${cab.hMm} mm`}`, qty: L.counts[id], note: "+ spare per Samsung configurator (typically 1)" }; }));
    res.bom = bom;
    return res;
  }
  function recommend(cat, cfg, L) {
    const base = L.base;
    const list = cat.controllers.filter((s) => s.brand === "samsung" && (!base.sboxes || base.sboxStrict === false || base.sboxes.includes(s.id)));
    const out = []; list.forEach((ctrl) => { try { const r = compute(cat, Object.assign({}, cfg, { ctrlId: ctrl.id }), L); const n = r.data.controllers.length;
      out.push({ ctrl, cards: n, count: n, ports: r.data.chains.length, warn: r.data.warnings.length, def: base.defaultSbox === ctrl.id ? 0 : 1 }); } catch (e) { /* not modeled for this S-Box */ } });
    out.sort((a, b) => (a.count - b.count) || (a.warn - b.warn) || (a.def - b.def) || ((a.ctrl.tier || 1) - (b.ctrl.tier || 1)));
    return out;
  }
  const api = { compute, recommend, bands };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSMixedSamsung = api;
})(typeof self !== "undefined" ? self : this);
