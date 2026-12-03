/* IVS dvLED Wiring Planner — pure calculation engine (no DOM).
 * Coordinates: c = column 1..cols (left→right, FRONT VIEW), r = row 1..rows (bottom→top).
 * Routing: vertical, starting bottom-left (per Absen KLCOB V2 "S"-type up-down and NX manual column examples).
 */
(function (root) {
  "use strict";
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function cabinetArea(cab) { return (cab.wMm / 1000) * (cab.hMm / 1000); }

  /* Electrical basis for a { volts, breakerAmps } request (Absen engine; own copy, not shared with the other brand engine). */
  function electricalFor(cat, cfg) {
    const E = cat.electrical;
    const v = Number(cfg && cfg.volts), a = Number(cfg && cfg.breakerAmps);
    const volts = (v >= 100 && v <= 300) ? v : E.volts;
    const breakerA = (a > 0 && a <= 100) ? a : E.breakerA;
    const necFactor = E.necFactor || 0.8;
    return Object.assign({}, E, { volts, breakerA, circuitW: Math.round(volts * breakerA * necFactor), circuitWMax: volts * breakerA, high: volts >= 200 });
  }

  function cabinetDerived(cab, cat, volts) {
    const area = cabinetArea(cab);
    const maxW = cab.wM2Max * area, avgW = cab.wM2Avg * area;
    const btuMax = (cab.btuM2Max != null ? cab.btuM2Max : cab.wM2Max * 3.412) * area;
    const btuAvg = (cab.btuM2Avg != null ? cab.btuM2Avg : cab.wM2Avg * 3.412) * area;
    const run110 = cab.run110 != null ? cab.run110 : Math.floor(cat.rules.derivedRunBudgetW / maxW);
    const budget208 = cat.rules.derivedRunBudgetW208 != null ? cat.rules.derivedRunBudgetW208 : cat.rules.derivedRunBudgetW * 2 * 208 / 220;
    const run220Src = cab.run220 != null ? "manual" : "estimated";
    /* run220 stays the catalog figure: published 220 V cap, or the 208 V estimate when Absen publishes nothing. */
    const run220 = cab.run220 != null ? cab.run220 : Math.floor(budget208 / maxW);
    /* At 208 V (or any planned voltage below Absen's 220 V rating), scale a published 220 V cap by volts/220
     * (floored, at least 1) so cable amperage stays within Absen's rating. Estimated models already use the 208 V budget. */
    const run208 = cab.run220 != null ? Math.max(1, Math.floor(cab.run220 * 208 / 220)) : run220;
    const high = volts != null && volts >= 200;
    const runCap = high
      ? (cab.run220 != null ? Math.max(1, Math.floor(cab.run220 * (volts / 220))) : run220)
      : run110;
    return { area, maxW, avgW, btuMax, btuAvg, px: cab.pxW * cab.pxH, run110, run110Src: cab.run110 != null ? "manual" : "estimated",
      run220, run220Src, run208, runCap, runSrc: high ? run220Src : (cab.run110 != null ? "manual" : "estimated"), runLabel: high ? "208/220 V" : "110/120 V" };
  }

  /* Split a cols×rows wall into ordered chains of ≤ cap cabinets.
   * mode "column": whole columns per chain when they fit (snake within the group), else split columns into balanced vertical segments.
   * mode "serpentine": one continuous snake (up col 1, down col 2, …) chopped every `cap` cabinets. */
  function chainOrder(cols, rows, cap, mode) {
    if (cap < 1) throw new Error("Chain capacity < 1 cabinet");
    const chains = [];
    if (mode === "serpentine") {
      const seq = [];
      for (let c = 1; c <= cols; c++) {
        const up = (c % 2) === 1;
        for (let i = 0; i < rows; i++) seq.push([c, up ? i + 1 : rows - i]);
      }
      for (let i = 0; i < seq.length; i += cap) chains.push(seq.slice(i, i + cap));
      return chains;
    }
    if (cap >= rows) {
      const k = Math.floor(cap / rows);
      for (let c0 = 1; c0 <= cols; c0 += k) {
        const ch = [];
        for (let c = c0; c < Math.min(c0 + k, cols + 1); c++) {
          const up = ((c - c0) % 2) === 0;
          for (let i = 0; i < rows; i++) ch.push([c, up ? i + 1 : rows - i]);
        }
        chains.push(ch);
      }
    } else {
      const n = Math.ceil(rows / cap);
      const base = Math.floor(rows / n), extra = rows % n;
      for (let c = 1; c <= cols; c++) {
        let r = 1;
        for (let s = 0; s < n; s++) {
          const len = base + (s < extra ? 1 : 0);
          const ch = [];
          for (let i = 0; i < len; i++) ch.push([c, r + i]);
          r += len;
          chains.push(ch);
        }
      }
    }
    return chains;
  }

  function portCapacity(ctrl, bitDepth, cat) {
    const p = bitDepth === 10 ? ctrl.port10 : ctrl.port8;
    if (p == null) return null;
    return Math.min(p, cat.rules.absenPortMaxPx);
  }

  function allocateData(cab, ctrl, cols, rows, opts, cat) {
    const d = cabinetDerived(cab, cat);
    const portPx = portCapacity(ctrl, opts.bitDepth, cat);
    if (portPx == null) return { error: `${ctrl.name} has no published ${opts.bitDepth}-bit per-port capacity.` };
    const perPort = Math.floor(portPx / d.px);
    if (perPort < 1) return { error: `One ${cab.name} (${d.px.toLocaleString()} px) exceeds a single ${ctrl.name} port.` };
    const raw = chainOrder(cols, rows, perPort, opts.fillMode);
    const chains = []; const controllers = [];
    let cur = null;
    raw.forEach((cells) => {
      const px = cells.length * d.px;
      if (!cur || cur.ports.length >= ctrl.ports || cur.px + px > ctrl.maxPx) {
        cur = { index: controllers.length + 1, ports: [], px: 0 };
        controllers.push(cur);
      }
      const port = cur.ports.length + 1;
      const ch = { id: chains.length, ctrl: cur.index, port, label: `C${cur.index}-P${port}`, cells, px, pct: px / portPx };
      cur.ports.push(ch.id); cur.px += px; chains.push(ch);
    });
    // per-controller output-region size check
    const warnings = [];
    controllers.forEach((k) => {
      let c0 = 1e9, c1 = 0, r0 = 1e9, r1 = 0;
      k.ports.forEach((id) => chains[id].cells.forEach(([c, r]) => { c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }));
      k.regionW = (c1 - c0 + 1) * cab.pxW; k.regionH = (r1 - r0 + 1) * cab.pxH;
      k.pct = k.px / ctrl.maxPx;
      if (k.regionW > ctrl.maxW || k.regionH > ctrl.maxH) warnings.push(`CTRL ${k.index} region ${k.regionW}×${k.regionH} px exceeds ${ctrl.name} max output ${ctrl.maxW}×${ctrl.maxH}.`);
    });
    return { portPx, perPort, chains, controllers, warnings };
  }

  function allocatePower(cab, cols, rows, opts, cat) {
    const E = electricalFor(cat, opts);
    const d = cabinetDerived(cab, cat, E.volts);
    const loadPer = opts.absenFactor ? d.maxW * E.absenCoef / E.absenPF : d.maxW; // design VA per cabinet
    const circuitLimit = opts.circuitBasis === "max" ? E.circuitWMax : E.circuitW;
    const capCircuit = Math.floor(circuitLimit / loadPer);
    const runCap = Math.min(d.runCap, capCircuit);
    const limitedBy = d.runCap <= capCircuit
      ? (d.runSrc !== "manual" ? "estimated run limit"
        : (E.high && E.volts !== 220 ? `manual run limit (Absen ${d.run220} @220 V × ${E.volts}/220)` : "manual run limit"))
      : `${E.breakerA} A circuit capacity`;
    const raw = chainOrder(cols, rows, runCap, opts.fillMode);
    const runs = []; const circuits = [];
    let cur = null;
    raw.forEach((cells) => {
      const load = cells.length * loadPer;
      if (!cur || cur.runs.length >= E.maxRunsPerCircuit || cur.load + load > circuitLimit + 1e-9) {
        cur = { index: circuits.length + 1, runs: [], load: 0, maxW: 0, avgW: 0, cabs: 0 };
        circuits.push(cur);
      }
      const letter = LETTERS[cur.runs.length];
      const run = { id: runs.length, circuit: cur.index, letter, label: `CKT ${cur.index}${letter}`, cells,
        maxW: cells.length * d.maxW, avgW: cells.length * d.avgW, load };
      cur.runs.push(run.id); cur.load += load; cur.maxW += run.maxW; cur.avgW += run.avgW; cur.cabs += cells.length;
      runs.push(run);
    });
    circuits.forEach((k) => {
      k.amps = k.load / E.volts; k.pctBreaker = k.amps / E.breakerA;
      k.receptacle = k.runs.length <= 1 ? "Single" : k.runs.length === 2 ? "Duplex" : "Quad";
    });
    return { loadPer, circuitLimit, capCircuit, runCap, limitedBy, runs, circuits, volts: E.volts, breakerA: E.breakerA, runLabel: d.runLabel, runSrc: d.runSrc };
  }

  function computeWall(cat, cfg) {
    const cab = cat.cabinets.find((x) => x.id === cfg.cabId);
    const ctrl = cat.controllers.find((x) => x.id === cfg.ctrlId);
    if (!cab) throw new Error("Unknown cabinet " + cfg.cabId);
    if (!ctrl) throw new Error("Unknown controller " + cfg.ctrlId);
    const cols = Math.max(1, cfg.cols | 0), rows = Math.max(1, cfg.rows | 0);
    const opts = { bitDepth: cfg.bitDepth === 10 ? 10 : 8, fillMode: cfg.fillMode === "serpentine" ? "serpentine" : "column",
      absenFactor: cfg.absenFactor !== false, circuitBasis: cfg.circuitBasis === "max" ? "max" : "nec" };
    const E = electricalFor(cat, cfg);
    opts.volts = E.volts; opts.breakerAmps = E.breakerA;
    const d = cabinetDerived(cab, cat, E.volts);
    const n = cols * rows;
    const data = allocateData(cab, ctrl, cols, rows, opts, cat);
    const power = allocatePower(cab, cols, rows, opts, cat);
    const wMm = cols * cab.wMm, hMm = rows * cab.hMm;
    const summary = {
      cabinets: n, cols, rows, wMm, hMm, wFt: wMm / 304.8, hFt: hMm / 304.8,
      diagIn: Math.sqrt(wMm * wMm + hMm * hMm) / 25.4, areaM2: n * d.area,
      resW: cols * cab.pxW, resH: rows * cab.pxH, px: n * d.px,
      kg: n * cab.kg, lbs: n * cab.lbs,
      maxW: n * d.maxW, avgW: n * d.avgW, maxA: n * d.maxW / E.volts, avgA: n * d.avgW / E.volts,
      designVA: n * power.loadPer, designA: n * power.loadPer / E.volts,
      btuMax: n * d.btuMax, btuAvg: n * d.btuAvg,
      controllers: data.error ? null : data.controllers.length,
      units: data.error ? null : unitsFor(ctrl, data.controllers.length),
      ctrlLabel: data.error ? "—" : qtyLabel(ctrl, data.controllers.length),
      dataRuns: data.error ? null : data.chains.length,
      circuits: power.circuits.length, powerRuns: power.runs.length
    };
    const warnings = [].concat(data.warnings || []);
    if (data.error) warnings.push(data.error);
    if (d.runSrc !== "manual") warnings.push(E.high
      ? `${cab.name}: Absen does not publish a 208/220 V cabinets-per-cable figure — power run cap of ${d.runCap} at ${E.volts} V is ESTIMATED (1,340.18 W per cable ÷ panel max W). Confirm with Absen.`
      : `${cab.name}: Absen does not publish a 110 V cabinets-per-cable figure — power run cap of ${d.runCap} is ESTIMATED. Confirm with Absen.`);
    // cell lookup
    const cells = {};
    for (let c = 1; c <= cols; c++) for (let r = 1; r <= rows; r++) cells[c + "," + r] = { c, r };
    if (!data.error) data.chains.forEach((ch) => ch.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { dChain: ch.id, dStep: i + 1 })));
    power.runs.forEach((ru) => ru.cells.forEach(([c, r], i) => Object.assign(cells[c + "," + r], { pRun: ru.id, pStep: i + 1 })));
    return { cab, ctrl, cfg: Object.assign({ cols, rows }, opts), derived: d, data, power, summary, warnings, cells };
  }

  /* Modular chassis (H2/H5/MX6000 Pro): catalog ports/maxPx/maxW are per output card; the allocator's
   * "controllers" are cards, and units = chassis needed. All-in-one boxes: units === controllers. */
  function unitsFor(ctrl, n) { return ctrl.modular ? Math.ceil(n / (ctrl.cardsPerUnit || 1)) : n; }
  function unitPorts(ctrl) { return ctrl.ports * (ctrl.modular ? (ctrl.cardsPerUnit || 1) : 1); }
  function qtyLabel(ctrl, n) {
    if (!n) return "—";
    if (!ctrl.modular) return `${n}× NovaStar ${ctrl.name}`;
    const u = unitsFor(ctrl, n);
    return `${u}× NovaStar ${ctrl.unitName || ctrl.name} (${n}× ${ctrl.cardName || "output card"})`;
  }
  function recommendController(cat, cfg) {
    const out = cat.controllers.map((ctrl) => {
      const r = computeWall(cat, Object.assign({}, cfg, { ctrlId: ctrl.id }));
      const n = r.data.error ? Infinity : r.data.controllers.length;
      return { ctrl, cards: n, count: isFinite(n) ? unitsFor(ctrl, n) : Infinity, ports: r.data.error ? Infinity : r.data.chains.length, warn: r.data.warnings ? r.data.warnings.length : 0 };
    }).filter((x) => isFinite(x.count));
    // fewest boxes → no size warnings → simplest tier (all-in-one < COEX box < modular chassis) → smallest box → VX first
    out.sort((a, b) => (a.count - b.count) || (a.warn - b.warn) || ((a.ctrl.tier || 1) - (b.ctrl.tier || 1)) || (unitPorts(a.ctrl) - unitPorts(b.ctrl)) || ((a.ctrl.family.startsWith("VX") ? 0 : 1) - (b.ctrl.family.startsWith("VX") ? 0 : 1)));
    return out;
  }

  const api = { electricalFor, computeWall, chainOrder, recommendController, cabinetDerived, portCapacity, unitsFor, unitPorts, qtyLabel, LETTERS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSCalc = api;
})(typeof self !== "undefined" ? self : this);
