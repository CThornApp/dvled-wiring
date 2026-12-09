/* connectION — Absen / NovaStar allocator for MIXED cabinet sizes. Absen only (uses calc.js helpers, never samsung.js).
 * Data: same routing as calc.js (vertical, bottom-left start, whole columns per port when they fit, else balanced vertical
 *   segments; or one serpentine), but port capacity is counted in PIXELS of the actual cabinets (≤ min(NovaStar port, 655,360 px)),
 *   because a 240×540 panel carries a quarter of the 960×540 panel's pixels.
 * Power: a power chain may hold the same NUMBER of cabinets as the full-size cabinet's cabinets-per-cable cap, counting each
 *   smaller cabinet as one cabinet (Chas, 2026-12-08). Circuit capacity counts each cabinet as its share of a full cabinet's
 *   power (cabinet load ÷ full-size cabinet load). A chain is split only if its combined load exceeds one circuit. */
(function (root) {
  "use strict";
  const Calc = (typeof module !== "undefined" && module.exports) ? require("./calc.js") : root.IVSCalc;
  const LETTERS = Calc.LETTERS;

  function seqColumn(c, rows, up) { const s = []; for (let i = 0; i < rows; i++) s.push([c, up ? i + 1 : rows - i]); return s; }

  /* Pixel-budget version of calc.js chainOrder. pxOf([c,r]) = cabinet pixels. With uniform cabinets it yields the same chains. */
  function chainOrderPx(cols, rows, budget, mode, pxOf) {
    const chains = [];
    if (mode === "serpentine") {
      const seq = []; for (let c = 1; c <= cols; c++) seq.push(...seqColumn(c, rows, (c % 2) === 1));
      let cur = [], px = 0;
      seq.forEach((cell) => { const p = pxOf(cell); if (cur.length && px + p > budget) { chains.push(cur); cur = []; px = 0; } cur.push(cell); px += p; });
      if (cur.length) chains.push(cur);
      return chains;
    }
    const colPx = (c) => { let s = 0; for (let r = 1; r <= rows; r++) s += pxOf([c, r]); return s; };
    let grp = null, gpx = 0;
    const flush = () => { if (grp) chains.push(grp); grp = null; gpx = 0; };
    for (let c = 1; c <= cols; c++) {
      const p = colPx(c);
      if (p <= budget) { // whole column fits one port: snake whole columns together while they fit
        if (grp && gpx + p > budget) flush();
        if (!grp) { grp = []; grp.k = 0; }
        grp.push(...seqColumn(c, rows, (grp.k % 2) === 0)); grp.k++; gpx += p;
      } else { // column too big for one port: balanced vertical segments (longer segments at the bottom, as calc.js)
        flush();
        for (let n = Math.ceil(p / budget); n <= rows; n++) {
          const base = Math.floor(rows / n), extra = rows % n, segs = []; let r = 1, ok = true;
          for (let s = 0; s < n; s++) { const len = base + (s < extra ? 1 : 0), ch = []; for (let i = 0; i < len; i++) ch.push([c, r + i]); r += len; if (ch.reduce((a, x) => a + pxOf(x), 0) > budget) ok = false; segs.push(ch); }
          if (ok) { chains.push(...segs); break; }
        }
      }
    }
    flush();
    chains.forEach((ch) => delete ch.k);
    return chains;
  }

  function compute(cat, cfg, L) {
    const base = L.base, ctrl = cat.controllers.find((x) => x.id === cfg.ctrlId);
    if (!ctrl) throw new Error("Unknown controller " + cfg.ctrlId);
    const cols = L.cols, rows = L.rows;
    const opts = { bitDepth: cfg.bitDepth === 10 ? 10 : 8, fillMode: cfg.fillMode === "serpentine" ? "serpentine" : "column",
      absenFactor: cfg.absenFactor !== false, circuitBasis: cfg.circuitBasis === "max" ? "max" : "nec" };
    const E = Calc.electricalFor(cat, cfg); opts.volts = E.volts; opts.breakerAmps = E.breakerA;
    const cabAt = ([c, r]) => L.cell[c + "," + r];
    const dCache = {}; const dOf = (cab) => dCache[cab.id] || (dCache[cab.id] = Calc.cabinetDerived(cab, cat, E.volts));
    const pxOf = (cell) => dOf(cabAt(cell)).px;
    const dBase = dOf(base);
    const notes = [], warnings = [];

    /* ---- data ---- */
    let data;
    const portPx = Calc.portCapacity(ctrl, opts.bitDepth, cat);
    if (portPx == null) data = { error: `${ctrl.name} has no published ${opts.bitDepth}-bit per-port capacity.` };
    else {
      const big = Object.values(L.cell).find((cab) => dOf(cab).px > portPx);
      if (big) data = { error: `One ${big.name} (${dOf(big).px.toLocaleString()} px) exceeds a single ${ctrl.name} port.` };
      else {
        const raw = chainOrderPx(cols, rows, portPx, opts.fillMode, pxOf);
        const chains = [], controllers = []; let cur = null;
        raw.forEach((cells) => {
          const px = cells.reduce((a, x) => a + pxOf(x), 0);
          if (!cur || cur.ports.length >= ctrl.ports || cur.px + px > ctrl.maxPx) { cur = { index: controllers.length + 1, ports: [], px: 0 }; controllers.push(cur); }
          const port = cur.ports.length + 1;
          const ch = { id: chains.length, ctrl: cur.index, port, label: `C${cur.index}-P${port}`, cells, px, pct: px / portPx,
            mixedTypes: [...new Set(cells.map((x) => cabAt(x).id))] };
          cur.ports.push(ch.id); cur.px += px; chains.push(ch);
        });
        const dw = []; controllers.forEach((k) => {
          let c0 = 1e9, c1 = 0, r0 = 1e9, r1 = 0;
          k.ports.forEach((id) => chains[id].cells.forEach(([c, r]) => { c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }));
          k.regionW = 0; for (let c = c0; c <= c1; c++) k.regionW += L.colPxW[c];
          k.regionH = 0; for (let r = r0; r <= r1; r++) k.regionH += L.rowPxH[r];
          k.pct = k.px / ctrl.maxPx;
          if (k.regionW > ctrl.maxW || k.regionH > ctrl.maxH) dw.push(`CTRL ${k.index} region ${k.regionW}×${k.regionH} px exceeds ${ctrl.name} max output ${ctrl.maxW}×${ctrl.maxH}.`);
        });
        const perPortList = [...new Set(chains.map((c) => c.cells.length))].sort((a, b) => a - b);
        data = { portPx, perPort: perPortList.length === 1 ? perPortList[0] : `${perPortList[0]}–${perPortList[perPortList.length - 1]} (pixel-based)`, chains, controllers, warnings: dw };
        if (chains.some((c) => c.mixedTypes.length > 1)) notes.push("DATA (assumption, not verified by Absen): small panels are daisy-chained on the same network cable as full-size panels, following the stock vertical routing. Port loading is counted in actual pixels.");
      }
    }

    /* ---- power ---- */
    const loadOf = (cab) => { const d = dOf(cab); return opts.absenFactor ? d.maxW * E.absenCoef / E.absenPF : d.maxW; };
    const circuitLimit = opts.circuitBasis === "max" ? E.circuitWMax : E.circuitW;
    const capCircuit = Math.floor(circuitLimit / loadOf(base));
    const unknownCabs = [...new Set(Object.values(L.cell).filter((c) => c.powerChainUnknown).map((c) => c.name))];
    const assumedSameChain = unknownCabs.length > 0;
    // Same cabinet COUNT on a power chain as the full-size cabinet. Do not shorten the chain just because
    // the full-size circuit capacity is a smaller cabinet count: smaller cabinets count as a fraction of a full cabinet.
    const runCap = assumedSameChain ? dBase.runCap : Math.min(dBase.runCap, capCircuit);
    const limitedByBase = dBase.runCap <= capCircuit
      ? (dBase.runSrc !== "manual" ? "estimated run limit" : (E.high && E.volts !== 220 ? `manual run limit (Absen ${dBase.run220} @220 V × ${E.volts}/220)` : "manual run limit"))
      : `${E.breakerA} A circuit capacity`;
    let raw = Calc.chainOrder(cols, rows, runCap, opts.fillMode);
    if (assumedSameChain) {
      const split = [];
      raw.forEach((cells) => {
        let curCells = [], load = 0;
        cells.forEach((cell) => {
          const w = loadOf(cabAt(cell));
          if (curCells.length && load + w > circuitLimit + 1e-9) { split.push(curCells); curCells = []; load = 0; }
          curCells.push(cell); load += w;
        });
        if (curCells.length) split.push(curCells);
      });
      raw = split;
    }
    const runs = [], circuits = []; let cur = null;
    raw.forEach((cells) => {
      const cabs = cells.map(cabAt), load = cabs.reduce((a, c) => a + loadOf(c), 0);
      if (!cur || cur.runs.length >= E.maxRunsPerCircuit || cur.load + load > circuitLimit + 1e-9) { cur = { index: circuits.length + 1, runs: [], load: 0, maxW: 0, avgW: 0, cabs: 0 }; circuits.push(cur); }
      const letter = LETTERS[cur.runs.length];
      const unverified = false;
      const run = { id: runs.length, circuit: cur.index, letter, label: `CKT ${cur.index}${letter}`, cells,
        maxW: cabs.reduce((a, c) => a + dOf(c).maxW, 0), avgW: cabs.reduce((a, c) => a + dOf(c).avgW, 0), load, unverified };
      cur.runs.push(run.id); cur.load += load; cur.maxW += run.maxW; cur.avgW += run.avgW; cur.cabs += cells.length; if (unverified) cur.unverified = true;
      runs.push(run);
    });
    circuits.forEach((k) => { k.amps = k.load / E.volts; k.pctBreaker = k.amps / E.breakerA; k.receptacle = k.runs.length <= 1 ? "Single" : k.runs.length === 2 ? "Duplex" : "Quad"; });
    const nUnv = runs.filter((r) => r.unverified).length;
    const share = (cab) => loadOf(cab) / loadOf(base);
    const shareText = unknownCabs.map((name) => {
      const cab = Object.values(L.cell).find((c) => c.name === name);
      return `${name} = ${share(cab).toFixed(2)} of a full ${base.name}`;
    }).join("; ");
    const limitedBy = assumedSameChain
      ? `${limitedByBase} for ${base.name}; power chains use the same cabinet count (${runCap}). Circuit capacity counts each smaller cabinet as its share of a full cabinet${shareText ? ": " + shareText : ""}.`
      : limitedByBase;
    const power = { loadPer: loadOf(base), circuitLimit, capCircuit, runCap, limitedBy, runs, circuits, volts: E.volts, breakerA: E.breakerA, runLabel: dBase.runLabel, runSrc: dBase.runSrc,
      unverifiedRuns: nUnv, unknownCabs };
    if (assumedSameChain) {
      notes.push(`POWER (assumed): a power chain holds the same number of cabinets as ${base.name} (${runCap}), counting each smaller cabinet as one. A circuit is loaded by each cabinet's share of a full ${base.name}${shareText ? " (" + shareText + ")" : ""}.`);
    }

    /* ---- summary ---- */
    const cellsArr = Object.keys(L.cell).map((k) => L.cell[k]);
    const sum = (f) => cellsArr.reduce((a, c) => a + f(c), 0);
    const n = cellsArr.length;
    const wMm = L.wMm, hMm = L.hMm;
    let resW = 0; for (let c = 1; c <= cols; c++) resW += L.colPxW[c];
    let resH = 0; for (let r = 1; r <= rows; r++) resH += L.rowPxH[r];
    const kgKnown = cellsArr.every((c) => c.kg != null);
    const designVA = sum(loadOf);
    const summary = {
      cabinets: n, cols, rows, wMm, hMm, wFt: wMm / 304.8, hFt: hMm / 304.8, diagIn: Math.sqrt(wMm * wMm + hMm * hMm) / 25.4, areaM2: sum((c) => dOf(c).area),
      resW, resH, px: sum((c) => dOf(c).px), kg: kgKnown ? sum((c) => c.kg) : null, lbs: kgKnown ? sum((c) => c.lbs) : null,
      maxW: sum((c) => dOf(c).maxW), avgW: sum((c) => dOf(c).avgW), btuMax: sum((c) => dOf(c).btuMax), btuAvg: sum((c) => dOf(c).btuAvg),
      designVA, designA: designVA / E.volts,
      controllers: data.error ? null : data.controllers.length, units: data.error ? null : Calc.unitsFor(ctrl, data.controllers.length),
      ctrlLabel: data.error ? "—" : Calc.qtyLabel(ctrl, data.controllers.length), dataRuns: data.error ? null : data.chains.length,
      circuits: circuits.length, powerRuns: runs.length, fullCabinets: L.fullCount, smallCabinets: L.smallCount
    };
    summary.maxA = summary.maxW / E.volts; summary.avgA = summary.avgW / E.volts;
    if (!kgKnown) warnings.push("Weight: Absen has not published a weight for every small panel used here — total weight not shown.");
    [].concat(data.warnings || []).forEach((w) => warnings.unshift(w));
    if (data.error) warnings.unshift(data.error);
    if (dBase.runSrc !== "manual") warnings.push(E.high
      ? `${base.name}: Absen does not publish a 208/220 V cabinets-per-cable figure — power run cap of ${dBase.runCap} at ${E.volts} V is ESTIMATED (1,340.18 W per cable ÷ panel max W). Confirm with Absen.`
      : `${base.name}: Absen does not publish a 110 V cabinets-per-cable figure — power run cap of ${dBase.runCap} is ESTIMATED. Confirm with Absen.`);

    const cells = {};
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) { const cab = L.cell[c + "," + r]; cells[c + "," + r] = { c, r, cab, d: dOf(cab) }; }
    if (!data.error) data.chains.forEach((ch) => ch.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { dChain: ch.id, dStep: i + 1 })));
    runs.forEach((ru) => ru.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { pRun: ru.id, pStep: i + 1 })));
    return { brand: "absen", cab: base, ctrl, cfg: Object.assign({ cols, rows }, opts), derived: dBase, data, power, summary, warnings, cells, mixedNotes: notes };
  }

  function recommend(cat, cfg, L) {
    const out = cat.controllers.map((ctrl) => {
      const r = compute(cat, Object.assign({}, cfg, { ctrlId: ctrl.id }), L);
      const n = r.data.error ? Infinity : r.data.controllers.length;
      return { ctrl, cards: n, count: isFinite(n) ? Calc.unitsFor(ctrl, n) : Infinity, ports: r.data.error ? Infinity : r.data.chains.length, warn: r.data.warnings ? r.data.warnings.length : 0 };
    }).filter((x) => isFinite(x.count));
    out.sort((a, b) => (a.count - b.count) || (a.warn - b.warn) || ((a.ctrl.tier || 1) - (b.ctrl.tier || 1)) || (Calc.unitPorts(a.ctrl) - Calc.unitPorts(b.ctrl)) || ((a.ctrl.family.startsWith("VX") ? 0 : 1) - (b.ctrl.family.startsWith("VX") ? 0 : 1)));
    return out;
  }
  const api = { compute, recommend, chainOrderPx };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSMixedAbsen = api;
})(typeof self !== "undefined" ? self : this);
