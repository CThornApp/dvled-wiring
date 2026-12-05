/* connectION core — browser entry. The app already loads js/calc.js, js/samsung.js, js/engine.js and js/render.js
 * as classic scripts (window.IVSCalc / IVSSamsung / IVSEngine / IVSRender); this module wires those same objects
 * into the shared planner + PDF builder. Needs an import map (or bundler) that resolves "pdf-lib", e.g.
 *   <script type="importmap">{ "imports": { "pdf-lib": "./vendor/pdf-lib.esm.min.js" } }</script>
 * Works in Chrome/Edge 89+, Firefox 108+, Safari 16.4+ (iOS 16.4+). */
import { createPlanner, PlanError, LIMITS } from "./plan.js";
import { buildWiringPdf, pdfText } from "./pdf.js";

const g = typeof self !== "undefined" ? self : globalThis;
export const Engine = g.IVSEngine, Render = g.IVSRender;
if (!Engine || !Render) throw new Error("core/browser.js: load js/calc.js, js/samsung.js, js/engine.js and js/render.js first");
const planner = createPlanner({ Engine, Render });
export const { planWall, resolve, listModels, controllersFor } = planner;
export { PlanError, LIMITS, buildWiringPdf, pdfText };
export function planPdf(plan, opts) {
  return buildWiringPdf(plan.res, Object.assign({ Render, catalogVersion: plan.catalogVersion, reference: plan.input.reference }, opts || {}));
}
