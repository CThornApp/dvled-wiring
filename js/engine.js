/* connectION — manufacturer engine dispatcher. Absen → calc.js (Absen + NovaStar, unchanged);
 * Samsung → samsung.js. Each engine only ever sees its own brand's cabinets and controllers. */
(function (root) {
  "use strict";
  const Calc = (typeof module !== "undefined" && module.exports) ? require("./calc.js") : root.IVSCalc;
  const Sam = (typeof module !== "undefined" && module.exports) ? require("./samsung.js") : root.IVSSamsung;
  const brandOf = (x) => (x && x.brand) || "absen";
  const memo = new WeakMap();
  function catFor(cat, brand) { // brand-only view of the catalog (cached per catalog object)
    let m = memo.get(cat); if (!m) { m = {}; memo.set(cat, m); }
    if (!m[brand]) m[brand] = Object.assign({}, cat, { cabinets: cat.cabinets.filter((c) => brandOf(c) === brand), controllers: cat.controllers.filter((c) => brandOf(c) === brand) });
    return m[brand];
  }
  function brands(cat) { const s = []; cat.cabinets.forEach((c) => { const b = brandOf(c); if (!s.includes(b)) s.push(b); }); return s; }
  function cabinetBrand(cat, cabId) { return brandOf(cat.cabinets.find((c) => c.id === cabId)); }
  function computeWall(cat, cfg) {
    const brand = cabinetBrand(cat, cfg.cabId);
    const sub = catFor(cat, brand);
    if (!sub.controllers.some((c) => c.id === cfg.ctrlId)) throw new Error(`Controller ${cfg.ctrlId} is not a ${brand} controller`);
    if (brand === "samsung") return Sam.compute(sub, cfg);
    const r = Calc.computeWall(sub, cfg); r.brand = "absen"; return r;
  }
  function recommendController(cat, cfg) {
    const brand = cabinetBrand(cat, cfg.cabId);
    const sub = catFor(cat, brand);
    return brand === "samsung" ? Sam.recommend(sub, cfg) : Calc.recommendController(sub, cfg);
  }
  function qtyLabel(cat, ctrl, n) { return brandOf(ctrl) === "samsung" ? `${n}× Samsung ${ctrl.name}` : Calc.qtyLabel(ctrl, n); }
  const api = { computeWall, recommendController, catFor, brands, brandOf, cabinetBrand, qtyLabel };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IVSEngine = api;
})(typeof self !== "undefined" ? self : this);
