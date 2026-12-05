/* connectION core — pure wall planner (no DOM, no Node APIs). Runs in browsers, Node and Cloudflare Workers.
 * The engines are injected so this file never mixes brand logic: Samsung → js/samsung.js, Absen → js/calc.js,
 * dispatched by js/engine.js exactly as the app does. This file only validates requests, picks the controller
 * the app would show, calls the engine, and projects the engine result to JSON. */

export const LIMITS = Object.freeze({ maxCols: 64, maxRows: 40, voltages: [120, 208], breakerAmps: [20, 30], defaultBreakerAmps: 20, bitDepths: [8, 10], fillModes: ["column", "serpentine"] });

export class PlanError extends Error {
  constructor(message, field, valid, status = 400) { super(message); this.name = "PlanError"; this.field = field; this.valid = valid; this.status = status; }
  toJSON() { const o = { error: this.message }; if (this.field) o.field = this.field; if (this.valid !== undefined) o.valid = this.valid; return o; }
}

const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/[\s_]+/g, "");
const brandOf = (x) => (x && x.brand) || "absen";
/* Same product scope as the app: indoor cabinets only, no all-in-ones / outdoor (the catalog already excludes them; this is a guard). */
const inScope = (c) => !c.outdoor && !c.allInOne && !c.aio && !/outdoor|all[- ]?in[- ]?one/i.test(`${c.series || ""} ${c.category || ""} ${c.type || ""}`);

export function createPlanner({ Engine, Render }) {
  if (!Engine) throw new Error("createPlanner: Engine (js/engine.js) is required");

  function manufacturers(cat) {
    return Engine.brands(cat).map((b) => ({ key: b, name: (cat.manufacturers && cat.manufacturers[b] && cat.manufacturers[b].name) || (b === "absen" ? "Absen" : b),
      controllerBrand: (cat.manufacturers && cat.manufacturers[b] && cat.manufacturers[b].controllerBrand) || (b === "absen" ? "NovaStar" : "") }));
  }
  /* Controllers the app's selector offers for a cabinet (fillCtrls): brand-only; Samsung strict S-Box list unless sboxStrict === false. */
  function controllersFor(cat, cab) {
    const brand = brandOf(cab); let list = cat.controllers.filter((c) => brandOf(c) === brand);
    if (brand === "samsung" && cab.sboxes && cab.sboxStrict !== false) { const strict = cab.sboxes.map((id) => list.find((c) => c.id === id)).filter(Boolean); if (strict.length) list = strict; }
    return list;
  }
  function listModels(cat) {
    return manufacturers(cat).map((m) => ({ manufacturer: m.name, key: m.key, controllerBrand: m.controllerBrand,
      models: cat.cabinets.filter((c) => brandOf(c) === m.key && inScope(c)).map((c) => ({ model: c.id, name: c.name, series: c.series, pitchMm: c.pitch,
        cabinetMm: [c.wMm, c.hMm], cabinetPx: [c.pxW, c.pxH], controllers: controllersFor(cat, c).map((k) => k.id), defaultController: defaultController(cat, c, null) })) }));
  }
  /* Default controller: Samsung → the cabinet's configurator default S-Box (what the app opens with);
   * Absen → the app's Auto-rec pick (fewest units, then lowest tier) for this wall. */
  function defaultController(cat, cab, cfg) {
    const list = controllersFor(cat, cab);
    if (brandOf(cab) === "samsung") return (cab.defaultSbox && list.some((c) => c.id === cab.defaultSbox)) ? cab.defaultSbox : list[0].id;
    if (!cfg) return null; // depends on wall size for Absen
    const rec = Engine.recommendController(cat, Object.assign({}, cfg, { ctrlId: list[0].id }));
    return rec.length ? rec[0].ctrl.id : list[0].id;
  }

  function intIn(v, field, lo, hi) {
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (typeof n !== "number" || !Number.isInteger(n) || n < lo || n > hi) throw new PlanError(`${field} must be an integer from ${lo} to ${hi}`, field, { min: lo, max: hi });
    return n;
  }

  /* Validate a request and return the engine cfg the app would use. Throws PlanError (400) with the valid values. */
  function resolve(req, cat) {
    if (!req || typeof req !== "object" || Array.isArray(req)) throw new PlanError("Request body must be a JSON object", null, { example: { manufacturer: "Samsung", model: "IE015R", cols: 8, rows: 6, voltage: 208 } });
    const mfrs = manufacturers(cat);
    if (req.manufacturer == null || req.manufacturer === "") throw new PlanError("manufacturer is required", "manufacturer", mfrs.map((m) => m.name));
    const m = mfrs.find((x) => norm(x.name) === norm(req.manufacturer) || norm(x.key) === norm(req.manufacturer));
    if (!m) throw new PlanError(`Unknown manufacturer "${req.manufacturer}"`, "manufacturer", mfrs.map((x) => x.name));
    const cabs = cat.cabinets.filter((c) => brandOf(c) === m.key && inScope(c));
    if (req.model == null || req.model === "") throw new PlanError("model is required", "model", cabs.map((c) => c.id));
    const cab = cabs.find((c) => norm(c.id) === norm(req.model)) || cabs.find((c) => norm(c.name) === norm(req.model)) || cabs.find((c) => c.model && norm(c.model) === norm(req.model));
    if (!cab) throw new PlanError(`Unknown ${m.name} model "${req.model}"`, "model", cabs.map((c) => c.id));
    const cols = intIn(req.cols, "cols", 1, LIMITS.maxCols), rows = intIn(req.rows, "rows", 1, LIMITS.maxRows);
    const volts = Number(req.voltage != null ? req.voltage : req.volts);
    if (!LIMITS.voltages.includes(volts)) throw new PlanError("voltage must be 120 or 208", "voltage", LIMITS.voltages);
    let breakerAmps = LIMITS.defaultBreakerAmps;
    if (req.breakerAmps != null) { breakerAmps = Number(req.breakerAmps); if (!LIMITS.breakerAmps.includes(breakerAmps)) throw new PlanError("breakerAmps must be 20 (default) or 30", "breakerAmps", LIMITS.breakerAmps); }
    const sam = m.key === "samsung";
    const cfg = { cabId: cab.id, cols, rows, volts, breakerAmps, circuitBasis: "nec" };
    if (req.circuitBasis != null) { if (!["nec", "max"].includes(req.circuitBasis)) throw new PlanError('circuitBasis must be "nec" (80%, default) or "max" (100%)', "circuitBasis", ["nec", "max"]); cfg.circuitBasis = req.circuitBasis; }
    if (!sam) {
      cfg.bitDepth = 8; cfg.fillMode = "column"; cfg.absenFactor = true;
      if (req.bitDepth != null) { cfg.bitDepth = Number(req.bitDepth); if (!LIMITS.bitDepths.includes(cfg.bitDepth)) throw new PlanError("bitDepth must be 8 or 10", "bitDepth", LIMITS.bitDepths); }
      if (req.fillMode != null) { if (!LIMITS.fillModes.includes(req.fillMode)) throw new PlanError("fillMode must be column or serpentine", "fillMode", LIMITS.fillModes); cfg.fillMode = req.fillMode; }
    } else if (req.bitDepth != null || req.fillMode != null) throw new PlanError("bitDepth / fillMode apply to Absen only", req.bitDepth != null ? "bitDepth" : "fillMode", null);
    const ctrls = controllersFor(cat, cab);
    if (req.controller != null && req.controller !== "") {
      const k = ctrls.find((c) => norm(c.id) === norm(req.controller) || norm(c.name) === norm(req.controller));
      if (!k) throw new PlanError(`Controller "${req.controller}" is not valid for ${cab.id}`, "controller", ctrls.map((c) => c.id));
      cfg.ctrlId = k.id;
    } else cfg.ctrlId = defaultController(cat, cab, cfg);
    if (!sam) { const k = ctrls.find((c) => c.id === cfg.ctrlId); if (cfg.bitDepth === 10 && k.port10 == null) throw new PlanError(`${k.name}: 10-bit per-port load is not published by NovaStar; use bitDepth 8`, "bitDepth", [8]); }
    return { cfg, manufacturer: m, cab };
  }

  const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
  /* JSON projection of the engine result: everything the app's Summary / Legend / diagrams use, minus the per-cell map. */
  function toPlan(res, cat, extra) {
    const cab = res.cab, ctrl = res.ctrl;
    const plan = {
      api: "connectION wiring API v1",
      catalogVersion: cat.version,
      input: Object.assign({ manufacturer: brandOf(cab) === "samsung" ? "Samsung" : "Absen", model: cab.id, modelName: cab.name, cols: res.cfg.cols, rows: res.cfg.rows,
        voltage: res.power.volts, breakerAmps: res.power.breakerA, controller: ctrl.id, circuitBasis: res.cfg.circuitBasis || "nec" },
        brandOf(cab) === "samsung" ? {} : { bitDepth: res.cfg.bitDepth, fillMode: res.cfg.fillMode, absenFactor: res.cfg.absenFactor }, extra || {}),
      brand: res.brand,
      cabinet: clone(cab), controller: clone(ctrl), derived: clone(res.derived),
      summary: clone(res.summary), data: clone(res.data), power: clone(res.power),
      bom: clone(res.bom || null), warnings: clone(res.warnings || []),
      legend: Render ? { data: Render.lineLegend(res, "data"), power: Render.lineLegend(res, "power") } : undefined
    };
    Object.defineProperty(plan, "res", { value: res, enumerable: false }); // full engine result for the PDF builder (not serialized)
    return plan;
  }

  /* planWall({ manufacturer, model, cols, rows, voltage, breakerAmps = 20, controller?, reference? }, catalog) */
  function planWall(req, cat) {
    const { cfg } = resolve(req, cat);
    const res = Engine.computeWall(cat, cfg);
    return toPlan(res, cat, req.reference ? { reference: String(req.reference).slice(0, 200) } : null);
  }

  return { planWall, resolve, listModels, controllersFor, defaultController, toPlan, manufacturers, LIMITS };
}
